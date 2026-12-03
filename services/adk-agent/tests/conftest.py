import sys
from pathlib import Path
from typing import Any, AsyncGenerator
import json

from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import Settings


def make_site_profile(
    *,
    site_id: str = "site-lulea-node-north",
    site_name: str = "Lulea Hydro Campus",
    country: str = "Sweden",
    composite_score: float = 89.5,
    tier: str = "Optimal",
    disqualified: bool = False,
    blockers: list[dict[str, Any]] | None = None,
    warnings: list[dict[str, Any]] | None = None,
    water_stress: float = 0.3,
    flood_tier: str = "none",
    protected_overlap: bool = False,
    zoning_status: str = "industrial_approved",
    water_capped: bool = False,
    verified_at: str = "2026-09-14",
) -> dict[str, Any]:
    return {
        "site": {
            "id": site_id,
            "slug": site_id,
            "name": site_name,
            "region": "Nordics" if country == "Sweden" else "India",
            "country": country,
            "latitude": 65.5848,
            "longitude": 22.1567,
            "parcelAcres": 185,
            "summary": f"Candidate site {site_name}.",
            "environmental": {
                "waterStressIndex": water_stress,
                "floodRiskTier": flood_tier,
                "avgAmbientTempC": 2.8,
                "freeCoolingHoursYr": 8320,
                "renewableGridPct": 99,
                "protectedAreaOverlap": protected_overlap,
                "protectedBufferKm": 0.0 if protected_overlap else 24.0,
                "seismicRiskIndex": 0.6,
                "wildfireRiskTier": "low",
            },
            "legal": {
                "zoningStatus": zoning_status,
                "eiaRequired": False,
                "estPermittingMonths": 7,
                "waterAllocationCapped": water_capped,
                "taxIncentiveZone": True,
                "dataSovereigntyTier": "aligned",
                "regulatoryNotes": "Municipal digital infrastructure zoning approved.",
            },
            "geographical": {
                "substationDistanceKm": 1.1,
                "availableGridMw": 240,
                "dualFeedRedundant": True,
                "fiberDistanceKm": 1.4,
                "ixpLatencyMs": 14,
                "terrainSlopeDeg": 1.8,
                "highwayAccessKm": 2.0,
            },
            "community": {
                "nearestResidentialKm": 5.2,
                "communitySentimentScore": 91,
                "resourceCompetitionRisk": "low",
                "skilledWorkforceIndex": 78,
                "publicHearingRequired": False,
            },
            "citations": [
                {
                    "id": "cit-env-1",
                    "pillar": "environmental",
                    "sourceName": "SMHI Climate Atlas",
                    "sourceType": "Dataset",
                    "reliabilityTier": "primary_agency",
                    "verifiedAt": verified_at,
                    "excerpt": "Hydrological baseline and climate cooling hours.",
                },
                {
                    "id": "cit-legal-1",
                    "pillar": "legal",
                    "sourceName": "Zoning Gazette",
                    "sourceType": "Land-Use Plan",
                    "reliabilityTier": "primary_agency",
                    "verifiedAt": verified_at,
                    "excerpt": "Industrial zoning designation confirmed.",
                },
            ],
        },
        "evaluation": {
            "compositeScore": 0 if disqualified else composite_score,
            "rawWeightedScore": composite_score,
            "tier": "Disqualified" if disqualified else tier,
            "disqualified": disqualified,
            "normalizedWeights": {
                "environmental": 0.3,
                "legal": 0.25,
                "geographical": 0.25,
                "community": 0.2,
            },
            "pillarScores": {
                "environmental": {"pillar": "environmental", "score": 92, "weightedContribution": 27.6, "factors": []},
                "legal": {"pillar": "legal", "score": 90, "weightedContribution": 22.5, "factors": []},
                "geographical": {"pillar": "geographical", "score": 88, "weightedContribution": 22.0, "factors": []},
                "community": {"pillar": "community", "score": 87, "weightedContribution": 17.4, "factors": []},
            },
            "blockers": blockers or [],
            "warnings": warnings or [],
            "estimatedPue": 1.12,
            "estimatedWueLPerKwh": 0.16,
            "strengths": ["High free-cooling availability"],
            "risks": [],
        },
    }


class MockAdkGeminiLlm(BaseLlm):
    """Deterministic in-memory BaseLlm driving real ADK Runner tool calls and structured outputs."""

    model: str = "mock-gemini-2.5-flash"
    exercise_tools: bool = True
    optimistic_on_disqualified: bool = False

    def _detect_role(self, llm_request: LlmRequest) -> str:
        sys_inst = str(getattr(llm_request.config, "system_instruction", "") or "").lower()
        if "water risk investigation agent" in sys_inst:
            return "water"
        if "environmental investigation agent" in sys_inst:
            return "environmental"
        if "legal & permitting investigation agent" in sys_inst:
            return "legal"
        if "community impact investigation agent" in sys_inst:
            return "community"
        if "evidence auditor agent" in sys_inst:
            return "auditor"
        return "synthesizer"

    def _has_function_response(self, llm_request: LlmRequest) -> bool:
        for content in llm_request.contents or []:
            for part in getattr(content, "parts", None) or []:
                if getattr(part, "function_response", None) is not None:
                    return True
        return False

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        del stream
        role = self._detect_role(llm_request)

        if self.exercise_tools and not self._has_function_response(llm_request):
            tool_to_call = {
                "water": "check_site_water_telemetry",
                "environmental": "query_nearby_osm_features",
                "legal": "get_jurisdiction_regulations",
                "community": "query_nearby_osm_features",
                "auditor": "validate_current_evidence",
                "synthesizer": "get_site_mcda_baseline",
            }[role]
            call_part = types.Part.from_function_call(name=tool_to_call, args={})
            yield LlmResponse(
                content=types.Content(role="model", parts=[call_part]),
                partial=False,
            )
            return

        payload = self._build_payload_for_role(role)
        yield LlmResponse(
            content=types.Content(
                role="model",
                parts=[types.Part(text=json.dumps(payload))],
            ),
            partial=False,
        )

    def _build_payload_for_role(self, role: str) -> dict[str, Any]:
        if role == "water":
            return {
                "agentName": "Water Risk Agent",
                "summary": "Low baseline water stress verified via Aqueduct and Open-Meteo.",
                "confidence": 0.86,
                "verifiedFacts": ["WRI Aqueduct baseline water stress is low."],
                "assumptions": ["Closed-loop cooling blowdown remains minimal."],
                "missingData": ["Google Earth Engine surface-water anomaly check not configured."],
                "sources": [
                    {"name": "Open-Meteo Telemetry", "type": "live_api", "status": "verified"},
                    {"name": "Google Earth Engine", "type": "geospatial", "status": "not_configured"},
                ],
            }
        if role == "environmental":
            summary = (
                "No blockers detected; environmental conditions look ready to advance."
                if self.optimistic_on_disqualified
                else "Favorable free-cooling climate and checked OSM ecological features."
            )
            return {
                "agentName": "Environmental Agent",
                "summary": summary,
                "confidence": 0.91,
                "verifiedFacts": ["Checked climate and OSM environmental buffers."],
                "assumptions": ["Backup generator permitting aligns with local noise caps."],
                "missingData": [],
                "sources": [
                    {"name": "SMHI Climate Atlas", "type": "agency_dataset", "status": "verified"},
                    {"name": "OpenStreetMap Overpass API", "type": "live_api", "status": "verified"},
                ],
            }
        if role == "legal":
            return {
                "agentName": "Legal & Permitting Agent",
                "summary": "Zoning and EIA posture cross-checked against jurisdiction statutes.",
                "confidence": 0.84,
                "verifiedFacts": ["Zoning ordinance matched in statutory corpus."],
                "assumptions": ["7-month permitting track assumes zero third-party appeals."],
                "missingData": [],
                "sources": [
                    {"name": "GridAtlas Legal Corpus", "type": "regulatory", "status": "verified"}
                ],
            }
        if role == "community":
            return {
                "agentName": "Community Impact Agent",
                "summary": "Residential buffers and OSM sensitive receptors evaluated.",
                "confidence": 0.89,
                "verifiedFacts": ["Nearest residential boundary is > 5 km from parcel."],
                "assumptions": ["District heating off-take remains commercially viable."],
                "missingData": [],
                "sources": [
                    {"name": "OpenStreetMap Overpass API", "type": "live_api", "status": "verified"}
                ],
            }
        if role == "auditor":
            return {
                "contradictions": [],
                "unsupportedClaims": [],
                "missingSources": [],
                "overallEvidenceQuality": "Moderate-High",
                "summary": "Cross-agent verification completed against GridAtlas deterministic baseline.",
            }
        return {
            "executiveSummary": "Multi-agent investigation completed and aligned with GridAtlas MCDA baseline.",
            "keyRisks": ["Confirm dry-season utility allocation permit prior to FID."],
            "recommendedNextSteps": ["Lock substation interconnection and GEE satellite baseline if needed."],
        }


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        environment="development",
        gemini_api_key="test-gemini-key",
        gemini_model="gemini-3.5-flash-lite",
        gridatlas_api_url="http://gridatlas.test",
        adk_api_key="secret-adk-key",
        cors_origins="http://localhost:5173",
        rate_limit_per_minute=20,
        http_timeout_seconds=5.0,
        overpass_timeout_seconds=5.0,
        investigation_timeout_seconds=15.0,
    )
