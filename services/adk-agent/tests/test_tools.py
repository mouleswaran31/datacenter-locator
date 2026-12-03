import json
import httpx
import pytest
import respx

from app.config import Settings
from app.schemas.investigation import AgentSource, DomainAgentFinding, WeightProfileInput
from app.tools.earth_engine_tool import inspect_earth_engine_layer
from app.tools.evidence_validator import validate_investigation_evidence
from app.tools.gridatlas_client import (
    GridAtlasClient,
    GridAtlasNotFoundError,
    GridAtlasUpstreamError,
)
from app.tools.overpass_tool import query_osm_overpass
from app.tools.regulatory_tool import retrieve_regulatory_context
from app.tools.water_risk_tool import assess_water_telemetry
from tests.conftest import make_site_profile


@pytest.mark.asyncio
async def test_gridatlas_client_passes_weights_and_constraints(test_settings: Settings) -> None:
    profile = make_site_profile()
    with respx.mock(assert_all_called=True) as mock:
        route = mock.get("http://gridatlas.test/api/v1/sites/site-lulea-node-north").mock(
            return_value=httpx.Response(200, json={"data": profile})
        )
        client = GridAtlasClient(test_settings)
        data = await client.get_site_profile(
            "site-lulea-node-north",
            weights=WeightProfileInput(environmental=40, legal=30, geographical=20, community=10),
            required_mw=120,
            cooling_strategy="air_economizer",
            strict_flood_exclusion=True,
        )

    assert data["site"]["id"] == "site-lulea-node-north"
    params = dict(route.calls[0].request.url.params)
    assert params["wEnv"] == "40.0"
    assert params["wLegal"] == "30.0"
    assert params["requiredMw"] == "120"
    assert params["coolingStrategy"] == "air_economizer"
    assert params["strictFloodExclusion"] == "true"


@pytest.mark.asyncio
async def test_gridatlas_client_handles_404_and_timeout(test_settings: Settings) -> None:
    client = GridAtlasClient(test_settings)
    with respx.mock:
        respx.get("http://gridatlas.test/api/v1/sites/missing").mock(
            return_value=httpx.Response(404, json={"error": {"code": "not_found", "message": "missing"}})
        )
        with pytest.raises(GridAtlasNotFoundError):
            await client.get_site_profile("missing")

    with respx.mock:
        respx.get("http://gridatlas.test/api/v1/sites/slow").mock(
            side_effect=httpx.TimeoutException("timed out")
        )
        with pytest.raises(GridAtlasUpstreamError):
            await client.get_site_profile("slow")


@pytest.mark.asyncio
async def test_overpass_tool_verified_and_honest_timeout_fallback(test_settings: Settings) -> None:
    with respx.mock:
        respx.post(test_settings.overpass_api_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "elements": [
                        {"type": "node", "id": 1, "tags": {"power": "substation", "name": "Lulea 400kV"}},
                        {"type": "way", "id": 2, "tags": {"natural": "wetland", "name": "North Marsh"}},
                        {"type": "node", "id": 3, "tags": {"amenity": "school", "name": "Nordic School"}},
                    ]
                },
            )
        )
        ok = await query_osm_overpass(65.58, 22.15, radius_m=3000, settings=test_settings)

    assert ok["status"] == "verified"
    assert ok["summary"]["powerInfrastructureCount"] == 1
    assert ok["summary"]["protectedOrWaterCount"] == 1
    assert ok["summary"]["communityReceptorsCount"] == 1

    with respx.mock:
        respx.post(test_settings.overpass_api_url).mock(
            side_effect=httpx.TimeoutException("overpass timeout")
        )
        timed_out = await query_osm_overpass(65.58, 22.15, settings=test_settings)

    assert timed_out["status"] == "timeout"
    assert timed_out["summary"] is None
    assert "timed out" in timed_out["error"]


@pytest.mark.asyncio
async def test_water_risk_tool_combines_open_meteo_and_flags_stale_data(test_settings: Settings) -> None:
    with respx.mock:
        respx.get(test_settings.open_meteo_api_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "daily": {
                        "precipitation_sum": [2.0, 4.5, 1.5],
                        "et0_fao_evapotranspiration": [1.1, 1.3, 1.2],
                        "temperature_2m_max": [6.0, 7.5, 5.2],
                    }
                },
            )
        )
        res = await assess_water_telemetry(
            latitude=65.58,
            longitude=22.15,
            water_stress_index=3.4,
            water_allocation_capped=True,
            cooling_strategy="evaporative",
            required_mw=50.0,
            verified_dates=["2024-01-10"],
            settings=test_settings,
        )

    assert res["status"] == "verified"
    assert res["stressCategory"] == "High"
    assert res["openMeteo7DayForecast"]["sevenDayPrecipitationMm"] == 8.0
    assert any("older" in msg or ">180 days" in msg for msg in res["missingOrStaleFlags"])
    assert any("allocation permit cap" in msg for msg in res["missingOrStaleFlags"])


def test_earth_engine_tool_never_fabricates_when_unconfigured(test_settings: Settings) -> None:
    result = inspect_earth_engine_layer(65.58, 22.15, settings=test_settings)
    assert result["status"] == "not_configured"
    assert result["metrics"] is None
    assert "omitted rather than fabricated" in result["message"]


def test_regulatory_tool_distinguishes_statutes_and_fallback() -> None:
    known = retrieve_regulatory_context(
        country="Sweden",
        zoning_status="industrial_approved",
        eia_required=False,
        est_permitting_months=7,
        water_allocation_capped=False,
        data_sovereignty_tier="aligned",
        regulatory_notes="Norrbotten tax zone.",
    )
    assert known["corpusFallback"] is False
    assert any("EU Water Framework Directive" in item for item in known["verifiedRegulations"])
    assert len(known["assumptionsRequiringLegalSignOff"]) >= 1

    unknown = retrieve_regulatory_context(
        country="Atlantis",
        zoning_status="mixed_rezoning_required",
        eia_required=True,
        est_permitting_months=18,
        water_allocation_capped=True,
        data_sovereignty_tier="conditional",
    )
    assert unknown["corpusFallback"] is True
    assert any("rezoning approval decree" in gap.lower() for gap in unknown["missingRegulatoryRecords"])


def test_evidence_validator_detects_stale_unsupported_and_contradictions() -> None:
    profile = make_site_profile(
        disqualified=True,
        water_capped=True,
        verified_at="2023-01-01",
        blockers=[
            {
                "code": "PROTECTED_AREA_OVERLAP",
                "pillar": "environmental",
                "severity": "critical",
                "title": "Protected Habitat Overlap",
                "detail": "Wetland overlap.",
            }
        ],
    )
    findings = {
        "water": DomainAgentFinding(
            agent_name="Water Risk Agent",
            summary="Unrestricted municipal water availability claimed.",
            confidence=0.9,
            verified_facts=["Basin water is plentiful."],
            assumptions=[],
            missing_data=[],
            sources=[],
        ),
        "environmental": DomainAgentFinding(
            agent_name="Environmental Agent",
            summary="No blockers detected; ready to advance immediately.",
            confidence=0.95,
            verified_facts=["Clean parcel."],
            assumptions=[],
            missing_data=[],
            sources=[AgentSource(name="SMHI", type="dataset", status="verified")],
        ),
        "legal": DomainAgentFinding(
            agent_name="Legal & Permitting Agent",
            summary="Standard zoning exists.",
            confidence=0.8,
            verified_facts=["Industrial zoning"],
            assumptions=[],
            missing_data=[],
            sources=[AgentSource(name="Gazette", type="legal", status="verified")],
        ),
        "community": DomainAgentFinding(
            agent_name="Community Impact Agent",
            summary="Low residential proximity.",
            confidence=0.85,
            verified_facts=[],
            assumptions=[],
            missing_data=["Public hearing transcript missing"],
            sources=[],
        ),
    }

    report = validate_investigation_evidence(
        profile,
        findings,
        tool_statuses=[{"source": "Google Earth Engine", "status": "not_configured", "message": "Unset"}],
    )

    assert len(report["contradictions"]) >= 2
    assert len(report["unsupportedClaims"]) >= 1
    assert any("older than 365 days" in item for item in report["missingSources"])
    assert any("Google Earth Engine (not_configured)" in item for item in report["missingSources"])
    assert report["overallEvidenceQuality"] == "Low"
