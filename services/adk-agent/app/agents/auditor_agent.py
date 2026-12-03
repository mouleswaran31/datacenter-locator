from typing import Any, Callable

from google.adk.agents import LlmAgent

from app.schemas.investigation import AuditorReport

AUDITOR_AGENT_INSTRUCTION = """You are the GridAtlas Evidence Auditor Agent.
Critically examine the four parallel specialist findings in session state:
- Water finding: {water_finding}
- Environmental finding: {environmental_finding}
- Legal finding: {legal_finding}
- Community finding: {community_finding}

Rules:
1. Call validate_current_evidence and get_site_mcda_baseline to cross-check every domain agent claim against authoritative GridAtlas records and tool statuses.
2. Identify contradictions between agents or between an agent and GridAtlas deterministic blockers/caps.
3. Identify unsupported claims (facts asserted without a verified source) and missing/stale/unconfigured sources (such as unconfigured GEE or timed-out Overpass).
4. Set overallEvidenceQuality honestly ('High', 'Moderate-High', 'Moderate', or 'Low') and return strict JSON matching AuditorReport."""


def build_auditor_agent(
    model: Any,
    tools: list[Callable[..., Any]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> LlmAgent:
    """Create the Evidence Auditor ADK agent."""
    return LlmAgent(
        name="auditor_agent",
        model=model,
        description="Audits all domain findings for contradictions, unsupported claims, and missing sources.",
        instruction=AUDITOR_AGENT_INSTRUCTION,
        tools=tools,
        output_schema=AuditorReport,
        output_key="auditor_report",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
