from fastapi.testclient import TestClient

from app.agents.coordinator import InvestigationCoordinator, InvestigationTimeoutError
from app.config import Settings
from app.main import create_app
from app.schemas.investigation import (
    AgentFindingsBundle,
    AgentProgressStep,
    AgentSource,
    AuditorReport,
    DeterministicMcdaSummary,
    DomainAgentFinding,
    FinalSiteReport,
    InvestigationData,
)
from app.tools.gridatlas_client import GridAtlasNotFoundError


class _StubCoordinator:
    async def investigate(self, request) -> InvestigationData:
        finding = DomainAgentFinding(
            agent_name="Stub Agent",
            summary="Verified stub assessment.",
            confidence=0.9,
            verified_facts=["Verified MCDA baseline"],
            assumptions=[],
            missing_data=[],
            sources=[AgentSource(name="GridAtlas", type="internal", status="verified")],
        )
        return InvestigationData(
            site_id=request.site_id,
            site_name="Lulea Hydro Campus",
            generated_at="2026-12-03T10:00:00Z",
            decision="Advance",
            decision_reason="Optimal baseline and zero auditor gaps.",
            deterministic_mcda=DeterministicMcdaSummary(
                composite_score=90.5,
                tier="Optimal",
                disqualified=False,
                blockers=[],
                warnings=[],
            ),
            progress=[AgentProgressStep(agent="water_agent", status="completed", duration_ms=120)],
            agent_findings=AgentFindingsBundle(
                water=finding,
                environmental=finding,
                legal=finding,
                community=finding,
            ),
            auditor=AuditorReport(
                contradictions=[],
                unsupported_claims=[],
                missing_sources=[],
                overall_evidence_quality="High",
                summary="No issues.",
            ),
            final_report=FinalSiteReport(
                executive_summary="Ready to advance.",
                key_risks=[],
                recommended_next_steps=["Proceed to utility interconnect execution."],
            ),
        )


def test_health_endpoint_does_not_leak_secrets(test_settings: Settings) -> None:
    app = create_app(settings_override=test_settings, coordinator_override=_StubCoordinator())
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["geminiConfigured"] is True
    assert "test-gemini-key" not in str(body)
    assert "secret-adk-key" not in str(body)


def test_investigate_requires_valid_api_key_and_fails_closed_in_prod(test_settings: Settings) -> None:
    app = create_app(settings_override=test_settings, coordinator_override=_StubCoordinator())
    client = TestClient(app)

    unauth = client.post("/api/v1/investigate", json={"siteId": "site-lulea-node-north"})
    assert unauth.status_code == 401
    assert unauth.json()["error"]["code"] == "unauthorized"

    prod_no_key = test_settings.model_copy(update={"environment": "production", "adk_api_key": ""})
    prod_app = create_app(settings_override=prod_no_key, coordinator_override=_StubCoordinator())
    prod_client = TestClient(prod_app)
    fail_closed = prod_client.post("/api/v1/investigate", json={"siteId": "site-lulea-node-north"})
    assert fail_closed.status_code == 503
    assert fail_closed.json()["error"]["code"] == "adk_auth_not_configured"


def test_investigate_returns_503_when_gemini_key_missing(test_settings: Settings) -> None:
    no_gemini = test_settings.model_copy(update={"gemini_api_key": ""})
    app = create_app(
        settings_override=no_gemini,
        coordinator_override=InvestigationCoordinator(settings=no_gemini),
    )
    client = TestClient(app)
    res = client.post(
        "/api/v1/investigate",
        headers={"X-API-Key": "secret-adk-key"},
        json={"siteId": "site-lulea-node-north"},
    )
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "gemini_not_configured"


def test_investigate_validation_422_and_200_contract(test_settings: Settings) -> None:
    app = create_app(settings_override=test_settings, coordinator_override=_StubCoordinator())
    client = TestClient(app)

    bad = client.post(
        "/api/v1/investigate",
        headers={"X-API-Key": "secret-adk-key"},
        json={"siteId": "", "requiredMw": -5, "coolingStrategy": "unknown"},
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "validation_error"
    assert len(bad.json()["error"]["details"]) >= 1

    ok = client.post(
        "/api/v1/investigate",
        headers={"X-API-Key": "secret-adk-key"},
        json={
            "siteId": "site-lulea-node-north",
            "requiredMw": 60,
            "coolingStrategy": "closed_loop_liquid",
            "strictFloodExclusion": True,
            "weights": {"environmental": 35, "legal": 25, "geographical": 25, "community": 15},
        },
    )
    assert ok.status_code == 200
    data = ok.json()["data"]
    assert data["decision"] == "Advance"
    assert data["deterministicMcda"]["compositeScore"] == 90.5
    assert "agentFindings" in data
    assert "auditor" in data
    assert "finalReport" in data


def test_investigate_rate_limit_429_and_error_mappings(test_settings: Settings) -> None:
    limited_settings = test_settings.model_copy(update={"rate_limit_per_minute": 2})
    app = create_app(settings_override=limited_settings, coordinator_override=_StubCoordinator())
    client = TestClient(app)
    headers = {"X-API-Key": "secret-adk-key", "X-Forwarded-For": "203.0.113.42"}

    assert client.post("/api/v1/investigate", headers=headers, json={"siteId": "s1"}).status_code == 200
    assert client.post("/api/v1/investigate", headers=headers, json={"siteId": "s1"}).status_code == 200
    blocked = client.post("/api/v1/investigate", headers=headers, json={"siteId": "s1"})
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limit_exceeded"

    class _NotFoundCoordinator:
        async def investigate(self, request):
            raise GridAtlasNotFoundError(f"missing {request.site_id}")

    class _TimeoutCoordinator:
        async def investigate(self, request):
            raise InvestigationTimeoutError("pipeline timeout")

    nf_client = TestClient(create_app(settings_override=test_settings, coordinator_override=_NotFoundCoordinator()))
    assert (
        nf_client.post(
            "/api/v1/investigate",
            headers={"X-API-Key": "secret-adk-key"},
            json={"siteId": "nope"},
        ).status_code
        == 404
    )

    to_client = TestClient(create_app(settings_override=test_settings, coordinator_override=_TimeoutCoordinator()))
    assert (
        to_client.post(
            "/api/v1/investigate",
            headers={"X-API-Key": "secret-adk-key"},
            json={"siteId": "slow"},
        ).status_code
        == 504
    )
