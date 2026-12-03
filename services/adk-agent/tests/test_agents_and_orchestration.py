import uuid

from google.adk.agents import ParallelAgent, SequentialAgent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types
import httpx
import pytest
import respx

from app.agents.auditor_agent import build_auditor_agent
from app.agents.community_agent import build_community_agent
from app.agents.coordinator import InvestigationCoordinator, build_investigation_pipeline
from app.agents.environmental_agent import build_environmental_agent
from app.agents.legal_agent import build_legal_agent
from app.agents.water_agent import build_water_agent
from app.config import Settings
from app.schemas.investigation import InvestigationRequest
from tests.conftest import MockAdkGeminiLlm, make_site_profile


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("builder_fn", "expected_key", "expected_name"),
    [
        (build_water_agent, "water_finding", "water_agent"),
        (build_environmental_agent, "environmental_finding", "environmental_agent"),
        (build_legal_agent, "legal_finding", "legal_agent"),
        (build_community_agent, "community_finding", "community_agent"),
    ],
)
async def test_individual_domain_agents_execute_via_adk_runner(
    builder_fn, expected_key: str, expected_name: str
) -> None:
    def stub_tool() -> dict[str, str]:
        return {"status": "verified"}

    agent = builder_fn(MockAdkGeminiLlm(exercise_tools=False), [stub_tool])
    assert agent.name == expected_name
    assert agent.output_key == expected_key

    session_service = InMemorySessionService()
    session_id = f"unit-{uuid.uuid4().hex[:8]}"
    await session_service.create_session(app_name="test", user_id="u1", session_id=session_id)

    runner = Runner(app_name="test", agent=agent, session_service=session_service)
    msg = types.Content(role="user", parts=[types.Part(text="Investigate site.")])
    async for _ in runner.run_async(user_id="u1", session_id=session_id, new_message=msg):
        pass

    session = await session_service.get_session(app_name="test", user_id="u1", session_id=session_id)
    assert session is not None
    assert expected_key in session.state


@pytest.mark.asyncio
async def test_auditor_agent_runs_with_domain_state_inputs() -> None:
    def stub_validator() -> dict[str, list[str]]:
        return {"contradictions": [], "unsupportedClaims": [], "missingSources": []}

    auditor = build_auditor_agent(MockAdkGeminiLlm(exercise_tools=False), [stub_validator])
    assert auditor.name == "auditor_agent"
    assert auditor.output_key == "auditor_report"

    session_service = InMemorySessionService()
    session_id = f"aud-{uuid.uuid4().hex[:8]}"
    await session_service.create_session(
        app_name="test",
        user_id="u1",
        session_id=session_id,
        state={
            "water_finding": {"summary": "Water checked"},
            "environmental_finding": {"summary": "Env checked"},
            "legal_finding": {"summary": "Legal checked"},
            "community_finding": {"summary": "Community checked"},
        },
    )

    runner = Runner(app_name="test", agent=auditor, session_service=session_service)
    msg = types.Content(role="user", parts=[types.Part(text="Audit findings.")])
    async for _ in runner.run_async(user_id="u1", session_id=session_id, new_message=msg):
        pass

    session = await session_service.get_session(app_name="test", user_id="u1", session_id=session_id)
    assert session is not None
    assert "auditor_report" in session.state


def test_pipeline_structure_uses_parallel_and_sequential_adk_agents() -> None:
    buckets = {
        "water": [],
        "environmental": [],
        "legal": [],
        "community": [],
        "auditor": [],
        "synthesizer": [],
    }
    pipeline = build_investigation_pipeline(MockAdkGeminiLlm(), buckets)
    assert isinstance(pipeline, SequentialAgent)
    assert isinstance(pipeline.sub_agents[0], ParallelAgent)
    assert len(pipeline.sub_agents[0].sub_agents) == 4
    assert pipeline.sub_agents[1].name == "auditor_agent"
    assert pipeline.sub_agents[2].name == "report_synthesizer"


@pytest.mark.asyncio
async def test_coordinator_orchestrates_parallel_agents_tools_and_decision_gate(
    test_settings: Settings,
) -> None:
    profile = make_site_profile(composite_score=91.0, tier="Optimal", disqualified=False)

    with respx.mock(assert_all_called=False) as mock:
        mock.get("http://gridatlas.test/api/v1/sites/site-lulea-node-north").mock(
            return_value=httpx.Response(200, json={"data": profile})
        )
        mock.get("http://gridatlas.test/api/v1/sources").mock(
            return_value=httpx.Response(200, json={"data": []})
        )
        mock.get("http://gridatlas.test/api/v1/layers").mock(
            return_value=httpx.Response(200, json={"data": []})
        )
        mock.get(test_settings.open_meteo_api_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "daily": {
                        "precipitation_sum": [1.0, 2.0],
                        "et0_fao_evapotranspiration": [1.0, 1.0],
                        "temperature_2m_max": [5.0, 6.0],
                    }
                },
            )
        )
        mock.post(test_settings.overpass_api_url).mock(
            return_value=httpx.Response(200, json={"elements": []})
        )

        coordinator = InvestigationCoordinator(
            settings=test_settings,
            model_override=MockAdkGeminiLlm(exercise_tools=True),
        )
        result = await coordinator.investigate(
            InvestigationRequest(site_id="site-lulea-node-north", required_mw=40)
        )

    assert result.site_id == "site-lulea-node-north"
    assert result.deterministic_mcda.composite_score == 91.0
    assert result.decision == "Conditional"
    assert len(result.progress) == 6
    assert any("Google Earth Engine" in src for src in result.auditor.missing_sources)
    assert result.agent_findings.water.agent_name == "Water Risk Agent"


@pytest.mark.asyncio
async def test_disqualified_site_cannot_be_overridden_by_optimistic_ai_prose(
    test_settings: Settings,
) -> None:
    disqualified_profile = make_site_profile(
        site_id="site-kochi-wetland",
        site_name="Kochi Wetland Plot",
        country="India",
        disqualified=True,
        protected_overlap=True,
        blockers=[
            {
                "code": "PROTECTED_AREA_OVERLAP",
                "pillar": "environmental",
                "severity": "critical",
                "title": "Protected Habitat / Conservation Overlap",
                "detail": "Site overlaps protected Ramsar buffer.",
            }
        ],
    )

    with respx.mock(assert_all_called=False) as mock:
        mock.get("http://gridatlas.test/api/v1/sites/site-kochi-wetland").mock(
            return_value=httpx.Response(200, json={"data": disqualified_profile})
        )
        mock.get(test_settings.open_meteo_api_url).mock(
            return_value=httpx.Response(503, json={"error": "offline"})
        )
        mock.post(test_settings.overpass_api_url).mock(
            return_value=httpx.Response(429, text="rate limited")
        )

        coordinator = InvestigationCoordinator(
            settings=test_settings,
            model_override=MockAdkGeminiLlm(
                exercise_tools=True,
                optimistic_on_disqualified=True,
            ),
        )
        result = await coordinator.investigate(InvestigationRequest(site_id="site-kochi-wetland"))

    assert result.deterministic_mcda.disqualified is True
    assert result.decision == "Do Not Advance"
    assert "cannot override" in result.decision_reason.lower()
    assert len(result.auditor.contradictions) >= 1
