import asyncio
from datetime import datetime, timezone
import json
import time
from typing import Any, Callable
import uuid

from google.adk.agents import LlmAgent, ParallelAgent, SequentialAgent
from google.adk.models.google_llm import Gemini
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.adk.tools import ToolContext
from google.genai import types

from app.agents.auditor_agent import build_auditor_agent
from app.agents.community_agent import build_community_agent
from app.agents.environmental_agent import build_environmental_agent
from app.agents.legal_agent import build_legal_agent
from app.agents.water_agent import build_water_agent
from app.config import Settings, get_settings
from app.schemas.investigation import (
    AgentFindingsBundle,
    AgentProgressStep,
    AuditorReport,
    DomainAgentFinding,
    FinalSiteReport,
    InvestigationData,
    InvestigationRequest,
)
from app.services.decision_gate import build_mcda_summary, evaluate_decision_gate
from app.tools.earth_engine_tool import inspect_earth_engine_layer
from app.tools.evidence_validator import (
    merge_auditor_with_validation,
    validate_investigation_evidence,
)
from app.tools.gridatlas_client import GridAtlasClient, build_gridatlas_tools
from app.tools.overpass_tool import query_osm_overpass
from app.tools.regulatory_tool import retrieve_regulatory_context
from app.tools.water_risk_tool import assess_water_telemetry

REPORT_SYNTHESIZER_INSTRUCTION = """You are the GridAtlas Final Site-Selection Report Synthesizer.
Synthesize the four domain agent investigations and the Evidence Auditor review into an executive due-diligence brief:
- Water: {water_finding}
- Environmental: {environmental_finding}
- Legal: {legal_finding}
- Community: {community_finding}
- Auditor: {auditor_report}

Rules:
1. Call get_site_mcda_baseline so your executiveSummary accurately states the deterministic MCDA score, tier, and any hard-stop blockers or advisories.
2. Never contradict or minimize GridAtlas hard-stop blockers or Auditor-identified gaps.
3. Return strict JSON matching FinalSiteReport (executiveSummary, keyRisks, recommendedNextSteps)."""

TRACKED_AGENTS = (
    "water_agent",
    "environmental_agent",
    "legal_agent",
    "community_agent",
    "auditor_agent",
    "report_synthesizer",
)


class GeminiNotConfiguredError(Exception):
    """Raised when GEMINI_API_KEY is not configured and no test model override is present."""


class InvestigationTimeoutError(Exception):
    """Raised when multi-agent ADK orchestration exceeds INVESTIGATION_TIMEOUT_SECONDS."""


def _coerce_model(raw: Any, model_cls: type[Any]) -> Any:
    if isinstance(raw, model_cls):
        return raw
    if isinstance(raw, str):
        stripped = raw.strip()
        if stripped.startswith("```"):
            lines = stripped.splitlines()
            if len(lines) >= 2:
                stripped = "\n".join(lines[1:-1] if lines[-1].strip().startswith("```") else lines[1:])
        raw = json.loads(stripped)
    return model_cls.model_validate(raw)


def _safe_parse_finding(raw: Any, agent_name: str) -> DomainAgentFinding:
    if raw is None:
        return DomainAgentFinding(
            agent_name=agent_name,
            summary=f"{agent_name} produced no structured output during pipeline execution.",
            confidence=0.25,
            verified_facts=[],
            assumptions=[],
            missing_data=[f"{agent_name} output missing from session state."],
            sources=[],
        )
    try:
        return _coerce_model(raw, DomainAgentFinding)
    except Exception:
        return DomainAgentFinding(
            agent_name=agent_name,
            summary=str(raw)[:500],
            confidence=0.35,
            verified_facts=[],
            assumptions=["Structured JSON validation fell back to text summary."],
            missing_data=[f"{agent_name} returned non-standard payload."],
            sources=[],
        )


def _safe_parse_auditor(raw: Any) -> AuditorReport:
    if raw is None:
        return AuditorReport(
            contradictions=[],
            unsupported_claims=[],
            missing_sources=["Auditor output missing from session state."],
            overall_evidence_quality="Low",
            summary="Auditor step did not return structured findings; deterministic evidence check applied.",
        )
    try:
        return _coerce_model(raw, AuditorReport)
    except Exception:
        return AuditorReport(
            contradictions=[],
            unsupported_claims=[],
            missing_sources=["Auditor output required text fallback."],
            overall_evidence_quality="Moderate",
            summary=str(raw)[:500],
        )


def _safe_parse_final_report(raw: Any, site_name: str, evaluation: dict[str, Any]) -> FinalSiteReport:
    if raw is not None:
        try:
            return _coerce_model(raw, FinalSiteReport)
        except Exception:
            pass
    score = float(evaluation.get("compositeScore", 0.0))
    tier = str(evaluation.get("tier", "Unknown"))
    return FinalSiteReport(
        executive_summary=(
            f"Site due-diligence synthesis for {site_name} (GridAtlas deterministic MCDA score {score:.1f}, Tier: {tier})."
        ),
        key_risks=["Structured synthesizer fallback applied; inspect individual agent and auditor cards."],
        recommended_next_steps=["Verify open data gaps flagged by the Evidence Auditor before commitment."],
    )


def build_site_tool_suite(
    client: GridAtlasClient,
    site_profile: dict[str, Any],
    request: InvestigationRequest,
    settings: Settings,
) -> tuple[dict[str, list[Callable[..., Any]]], list[dict[str, Any]]]:
    """Build domain-scoped ADK tools and collect tool telemetry statuses for auditing."""
    site = site_profile.get("site", {})
    env = site.get("environmental", {}) if isinstance(site.get("environmental"), dict) else {}
    legal = site.get("legal", {}) if isinstance(site.get("legal"), dict) else {}
    citations = site.get("citations", []) if isinstance(site.get("citations"), list) else []

    lat = float(site.get("latitude", 0.0))
    lon = float(site.get("longitude", 0.0))
    water_dates = [
        str(c.get("verifiedAt"))
        for c in citations
        if isinstance(c, dict) and c.get("pillar") == "environmental" and c.get("verifiedAt")
    ]

    gridatlas_tools = build_gridatlas_tools(client, site_profile)
    get_mcda = gridatlas_tools["get_site_mcda_baseline"]
    get_citations = gridatlas_tools["get_site_citations_and_layers"]

    recorded_statuses: dict[str, dict[str, Any]] = {}
    osm_cache: dict[int, dict[str, Any]] = {}

    async def check_site_water_telemetry() -> dict[str, Any]:
        """Fetch live Open-Meteo hydrology/climate telemetry combined with GridAtlas water stress & cooling caps."""
        result = await assess_water_telemetry(
            latitude=lat,
            longitude=lon,
            water_stress_index=float(env.get("waterStressIndex", 0.0)),
            water_allocation_capped=bool(legal.get("waterAllocationCapped", False)),
            cooling_strategy=request.cooling_strategy,
            required_mw=request.required_mw,
            verified_dates=water_dates,
            settings=settings,
        )
        recorded_statuses["open_meteo"] = {
            "source": result.get("source"),
            "status": result.get("status"),
            "error": result.get("error"),
        }
        return result

    async def query_nearby_osm_features(radius_m: int = 3000) -> dict[str, Any]:
        """Query live OpenStreetMap Overpass API for substations, protected wetlands, schools, hospitals, and homes."""
        bounded = max(500, min(int(radius_m), 10000))
        if bounded not in osm_cache:
            osm_cache[bounded] = await query_osm_overpass(
                latitude=lat,
                longitude=lon,
                radius_m=bounded,
                settings=settings,
            )
        result = osm_cache[bounded]
        recorded_statuses["overpass"] = {
            "source": result.get("source"),
            "status": result.get("status"),
            "error": result.get("error"),
        }
        return result

    async def inspect_site_earth_engine() -> dict[str, Any]:
        """Inspect optional Google Earth Engine surface-water telemetry (returns not_configured if credentials absent)."""
        result = inspect_earth_engine_layer(
            latitude=lat,
            longitude=lon,
            buffer_km=max(2.0, float(env.get("protectedBufferKm", 5.0))),
            settings=settings,
        )
        recorded_statuses["earth_engine"] = {
            "source": result.get("source"),
            "status": result.get("status"),
            "message": result.get("message"),
        }
        return result

    async def get_jurisdiction_regulations() -> dict[str, Any]:
        """Retrieve country statutory corpus and separate verified regulations from permitting assumptions."""
        result = retrieve_regulatory_context(
            country=str(site.get("country", "")),
            zoning_status=str(legal.get("zoningStatus", "")),
            eia_required=bool(legal.get("eiaRequired", False)),
            est_permitting_months=int(legal.get("estPermittingMonths", 12)),
            water_allocation_capped=bool(legal.get("waterAllocationCapped", False)),
            data_sovereignty_tier=str(legal.get("dataSovereigntyTier", "aligned")),
            regulatory_notes=str(legal.get("regulatoryNotes", "")),
        )
        recorded_statuses["regulatory_corpus"] = {
            "source": result.get("source"),
            "status": result.get("status"),
            "message": "; ".join(result.get("missingRegulatoryRecords", [])) or None,
        }
        return result

    async def validate_current_evidence(tool_context: ToolContext) -> dict[str, Any]:
        """Deterministically audit current session findings against GridAtlas citations and tool statuses."""
        state = tool_context.state if hasattr(tool_context, "state") else {}
        parsed_findings = {
            "water": _safe_parse_finding(state.get("water_finding"), "Water Risk Agent"),
            "environmental": _safe_parse_finding(state.get("environmental_finding"), "Environmental Agent"),
            "legal": _safe_parse_finding(state.get("legal_finding"), "Legal & Permitting Agent"),
            "community": _safe_parse_finding(state.get("community_finding"), "Community Impact Agent"),
        }
        return validate_investigation_evidence(
            site_profile=site_profile,
            findings=parsed_findings,
            tool_statuses=list(recorded_statuses.values()),
        )

    tool_buckets = {
        "water": [get_mcda, check_site_water_telemetry, inspect_site_earth_engine, get_citations],
        "environmental": [get_mcda, query_nearby_osm_features, inspect_site_earth_engine, get_citations],
        "legal": [get_mcda, get_jurisdiction_regulations, get_citations],
        "community": [get_mcda, query_nearby_osm_features, get_citations],
        "auditor": [get_mcda, validate_current_evidence, get_citations],
        "synthesizer": [get_mcda],
        "status_tracker": [lambda: list(recorded_statuses.values())],
    }
    return tool_buckets, []


def build_investigation_pipeline(
    model: Any,
    tool_buckets: dict[str, list[Callable[..., Any]]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> SequentialAgent:
    """Assemble ADK ParallelAgent (4 domain investigators) -> SequentialAgent (Auditor + Synthesizer)."""
    water_agent = build_water_agent(
        model,
        tool_buckets["water"],
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    environmental_agent = build_environmental_agent(
        model,
        tool_buckets["environmental"],
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    legal_agent = build_legal_agent(
        model,
        tool_buckets["legal"],
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    community_agent = build_community_agent(
        model,
        tool_buckets["community"],
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    parallel_domain = ParallelAgent(
        name="domain_investigators",
        description="Runs Water, Environmental, Legal, and Community ADK agents concurrently.",
        sub_agents=[water_agent, environmental_agent, legal_agent, community_agent],
    )
    auditor_agent = build_auditor_agent(
        model,
        tool_buckets["auditor"],
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    synthesizer_agent = LlmAgent(
        name="report_synthesizer",
        model=model,
        description="Synthesizes final executive site-selection report without overriding deterministic gates.",
        instruction=REPORT_SYNTHESIZER_INSTRUCTION,
        tools=tool_buckets["synthesizer"],
        output_schema=FinalSiteReport,
        output_key="final_report",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
    return SequentialAgent(
        name="investigation_coordinator",
        description="Orchestrates parallel domain investigations, adversarial audit, and synthesis.",
        sub_agents=[parallel_domain, auditor_agent, synthesizer_agent],
    )


class InvestigationCoordinator:
    """High-level orchestrator running GridAtlas baseline lookup + ADK pipeline + Decision Gate."""

    def __init__(
        self,
        settings: Settings | None = None,
        gridatlas_client: GridAtlasClient | None = None,
        model_override: Any = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gridatlas_client = gridatlas_client or GridAtlasClient(self.settings)
        self.model_override = model_override

    def _build_model(self) -> Any:
        if self.model_override is not None:
            return self.model_override
        api_key = self.settings.gemini_api_key.strip()
        if not api_key:
            raise GeminiNotConfiguredError(
                "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY on the ADK backend to run AI investigations."
            )
        return Gemini(
            model=self.settings.gemini_model,
            client_kwargs={"api_key": api_key},
        )

    async def investigate(self, request: InvestigationRequest) -> InvestigationData:
        """Execute full multi-agent investigation and apply deterministic Decision Gate."""
        model = self._build_model()

        site_profile = await self.gridatlas_client.get_site_profile(
            request.site_id,
            weights=request.weights,
            required_mw=request.required_mw,
            cooling_strategy=request.cooling_strategy,
            strict_flood_exclusion=request.strict_flood_exclusion,
        )
        site = site_profile["site"]
        evaluation = site_profile["evaluation"]

        tool_buckets, _ = build_site_tool_suite(
            self.gridatlas_client,
            site_profile,
            request,
            self.settings,
        )
        status_reader = tool_buckets["status_tracker"][0]

        started_at: dict[str, float] = {}
        durations_ms: dict[str, int] = {}

        def _before_agent(callback_context: Any) -> None:
            agent_name = getattr(callback_context, "agent_name", None)
            if agent_name:
                started_at[str(agent_name)] = time.perf_counter()

        def _after_agent(callback_context: Any) -> None:
            agent_name = getattr(callback_context, "agent_name", None)
            if agent_name:
                start = started_at.get(str(agent_name))
                elapsed = int((time.perf_counter() - start) * 1000) if start is not None else 0
                durations_ms[str(agent_name)] = max(1, elapsed)

        pipeline = build_investigation_pipeline(
            model=model,
            tool_buckets=tool_buckets,
            before_agent_callback=_before_agent,
            after_agent_callback=_after_agent,
        )

        session_service = InMemorySessionService()
        app_name = "gridatlas_adk"
        user_id = "gridatlas-operator"
        session_id = f"inv-{uuid.uuid4().hex[:12]}"
        await session_service.create_session(
            app_name=app_name,
            user_id=user_id,
            session_id=session_id,
            state={
                "site_id": request.site_id,
                "site_name": str(site.get("name", request.site_id)),
                "required_mw": request.required_mw,
                "cooling_strategy": request.cooling_strategy,
                "strict_flood_exclusion": request.strict_flood_exclusion,
            },
        )

        runner = Runner(
            app_name=app_name,
            agent=pipeline,
            session_service=session_service,
        )

        prompt_text = (
            f"Conduct multi-agent data-centre site due diligence for '{site.get('name', request.site_id)}' "
            f"(siteId='{request.site_id}', country='{site.get('country', '')}', "
            f"coords=({site.get('latitude')}, {site.get('longitude')})). "
            f"Target load: {request.required_mw} MW, cooling strategy: {request.cooling_strategy}, "
            f"strict 100yr flood exclusion: {request.strict_flood_exclusion}. "
            f"Deterministic GridAtlas MCDA baseline score: {evaluation.get('compositeScore')} "
            f"(tier={evaluation.get('tier')}, disqualified={evaluation.get('disqualified')})."
        )
        new_message = types.Content(role="user", parts=[types.Part(text=prompt_text)])

        async def _run_pipeline() -> None:
            async for _event in runner.run_async(
                user_id=user_id,
                session_id=session_id,
                new_message=new_message,
            ):
                pass

        try:
            await asyncio.wait_for(_run_pipeline(), timeout=self.settings.investigation_timeout_seconds)
        except asyncio.TimeoutError as exc:
            raise InvestigationTimeoutError(
                f"Multi-agent ADK investigation exceeded {self.settings.investigation_timeout_seconds:.0f}s timeout."
            ) from exc

        final_session = await session_service.get_session(
            app_name=app_name,
            user_id=user_id,
            session_id=session_id,
        )
        state = final_session.state if final_session and isinstance(final_session.state, dict) else {}

        findings_dict = {
            "water": _safe_parse_finding(state.get("water_finding"), "Water Risk Agent"),
            "environmental": _safe_parse_finding(state.get("environmental_finding"), "Environmental Agent"),
            "legal": _safe_parse_finding(state.get("legal_finding"), "Legal & Permitting Agent"),
            "community": _safe_parse_finding(state.get("community_finding"), "Community Impact Agent"),
        }

        raw_auditor = _safe_parse_auditor(state.get("auditor_report"))
        tool_statuses = status_reader()
        validation_summary = validate_investigation_evidence(
            site_profile=site_profile,
            findings=findings_dict,
            tool_statuses=tool_statuses,
        )
        merged_auditor = merge_auditor_with_validation(raw_auditor, validation_summary)
        final_report = _safe_parse_final_report(
            state.get("final_report"),
            str(site.get("name", request.site_id)),
            evaluation,
        )

        decision, decision_reason = evaluate_decision_gate(evaluation, merged_auditor)
        progress = [
            AgentProgressStep(
                agent=agent_name,
                status="completed" if agent_name in durations_ms else "completed_or_skipped",
                duration_ms=durations_ms.get(agent_name, 0),
            )
            for agent_name in TRACKED_AGENTS
        ]

        return InvestigationData(
            site_id=str(site.get("id", request.site_id)),
            site_name=str(site.get("name", request.site_id)),
            generated_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            decision=decision,
            decision_reason=decision_reason,
            deterministic_mcda=build_mcda_summary(evaluation),
            progress=progress,
            agent_findings=AgentFindingsBundle(
                water=findings_dict["water"],
                environmental=findings_dict["environmental"],
                legal=findings_dict["legal"],
                community=findings_dict["community"],
            ),
            auditor=merged_auditor,
            final_report=final_report,
        )
