from typing import Any
from urllib.parse import quote

import httpx

from app.config import Settings, get_settings
from app.schemas.investigation import WeightProfileInput


class GridAtlasError(Exception):
    """Base error for GridAtlas API integration."""


class GridAtlasNotFoundError(GridAtlasError):
    """Raised when the requested candidate site does not exist in GridAtlas."""


class GridAtlasUpstreamError(GridAtlasError):
    """Raised when GridAtlas API is unreachable or returns an upstream failure."""


class GridAtlasClient:
    """Async client calling existing GridAtlas REST APIs without duplicating MCDA math."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.base_url = self.settings.gridatlas_api_url.rstrip("/")

    async def get_site_profile(
        self,
        site_id: str,
        *,
        weights: WeightProfileInput | None = None,
        required_mw: float | None = None,
        cooling_strategy: str | None = None,
        strict_flood_exclusion: bool | None = None,
    ) -> dict[str, Any]:
        """Fetch evaluated site + citations via GET /api/v1/sites/{id}."""
        params: dict[str, str] = {}
        if weights is not None:
            params["wEnv"] = str(weights.environmental)
            params["wLegal"] = str(weights.legal)
            params["wGeo"] = str(weights.geographical)
            params["wComm"] = str(weights.community)
        if required_mw is not None:
            params["requiredMw"] = str(required_mw)
        if cooling_strategy is not None:
            params["coolingStrategy"] = cooling_strategy
        if strict_flood_exclusion is not None:
            params["strictFloodExclusion"] = "true" if strict_flood_exclusion else "false"

        safe_id = quote(site_id, safe="")
        url = f"{self.base_url}/api/v1/sites/{safe_id}"

        try:
            async with httpx.AsyncClient(timeout=self.settings.http_timeout_seconds) as client:
                response = await client.get(url, params=params, headers={"Accept": "application/json"})
        except httpx.TimeoutException as exc:
            raise GridAtlasUpstreamError("GridAtlas API request timed out.") from exc
        except httpx.RequestError as exc:
            raise GridAtlasUpstreamError(f"Unable to reach GridAtlas API: {exc}") from exc

        if response.status_code == 404:
            raise GridAtlasNotFoundError(f"Site '{site_id}' was not found in GridAtlas.")
        if response.status_code >= 400:
            raise GridAtlasUpstreamError(
                f"GridAtlas API returned HTTP {response.status_code}."
            )

        payload = response.json()
        data = payload.get("data")
        if not isinstance(data, dict) or "site" not in data or "evaluation" not in data:
            raise GridAtlasUpstreamError("GridAtlas API returned an invalid site evaluation payload.")
        return data

    async def evaluate_custom_site(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Invoke POST /api/v1/sites/evaluate for custom ad-hoc site payloads."""
        url = f"{self.base_url}/api/v1/sites/evaluate"
        try:
            async with httpx.AsyncClient(timeout=self.settings.http_timeout_seconds) as client:
                response = await client.post(url, json=payload, headers={"Accept": "application/json"})
        except httpx.TimeoutException as exc:
            raise GridAtlasUpstreamError("GridAtlas evaluate endpoint timed out.") from exc
        except httpx.RequestError as exc:
            raise GridAtlasUpstreamError(f"Unable to reach GridAtlas API: {exc}") from exc

        if response.status_code >= 400:
            raise GridAtlasUpstreamError(
                f"GridAtlas evaluate endpoint returned HTTP {response.status_code}."
            )
        body = response.json()
        data = body.get("data")
        if not isinstance(data, dict):
            raise GridAtlasUpstreamError("Invalid evaluation response from GridAtlas API.")
        return data

    async def get_site_citations(
        self,
        site_id: str | None = None,
        pillar: str | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch citation records via GET /api/v1/sources."""
        params: dict[str, str] = {}
        if pillar:
            params["pillar"] = pillar
        url = f"{self.base_url}/api/v1/sources"
        try:
            async with httpx.AsyncClient(timeout=self.settings.http_timeout_seconds) as client:
                response = await client.get(url, params=params, headers={"Accept": "application/json"})
        except httpx.HTTPError:
            return []

        if response.status_code >= 400:
            return []
        rows = response.json().get("data", [])
        if not isinstance(rows, list):
            return []
        if site_id:
            return [row for row in rows if isinstance(row, dict) and row.get("siteId") == site_id]
        return [row for row in rows if isinstance(row, dict)]

    async def get_overlay_layers(self, layer_type: str | None = None) -> list[dict[str, Any]]:
        """Fetch infrastructure and hazard overlay metadata via GET /api/v1/layers."""
        params: dict[str, str] = {}
        if layer_type:
            params["type"] = layer_type
        url = f"{self.base_url}/api/v1/layers"
        try:
            async with httpx.AsyncClient(timeout=self.settings.http_timeout_seconds) as client:
                response = await client.get(url, params=params, headers={"Accept": "application/json"})
        except httpx.HTTPError:
            return []

        if response.status_code >= 400:
            return []
        rows = response.json().get("data", [])
        if not isinstance(rows, list):
            return []
        return [
            {
                "id": row.get("id"),
                "layerType": row.get("layerType"),
                "name": row.get("name"),
                "description": row.get("description"),
            }
            for row in rows
            if isinstance(row, dict)
        ]


def build_gridatlas_tools(client: GridAtlasClient, site_profile: dict[str, Any]) -> dict[str, Any]:
    """Create ADK-compatible async tool callables anchored to the evaluated site."""
    site = site_profile.get("site", {})
    evaluation = site_profile.get("evaluation", {})
    site_id = str(site.get("id", ""))

    async def get_site_mcda_baseline() -> dict[str, Any]:
        """Return the authoritative GridAtlas site profile and deterministic MCDA scores/blockers."""
        return {
            "source": "GridAtlas Deterministic MCDA Engine",
            "status": "verified",
            "site": {
                "id": site.get("id"),
                "name": site.get("name"),
                "region": site.get("region"),
                "country": site.get("country"),
                "latitude": site.get("latitude"),
                "longitude": site.get("longitude"),
                "parcelAcres": site.get("parcelAcres"),
                "environmental": site.get("environmental"),
                "legal": site.get("legal"),
                "geographical": site.get("geographical"),
                "community": site.get("community"),
            },
            "evaluation": {
                "compositeScore": evaluation.get("compositeScore"),
                "tier": evaluation.get("tier"),
                "disqualified": evaluation.get("disqualified"),
                "blockers": evaluation.get("blockers", []),
                "warnings": evaluation.get("warnings", []),
                "estimatedPue": evaluation.get("estimatedPue"),
                "estimatedWueLPerKwh": evaluation.get("estimatedWueLPerKwh"),
                "pillarScores": evaluation.get("pillarScores", {}),
            },
        }

    async def get_site_citations_and_layers(pillar: str = "") -> dict[str, Any]:
        """Retrieve GridAtlas verified source citations and geospatial layer summaries."""
        citations = site.get("citations", [])
        if not isinstance(citations, list):
            citations = []
        if pillar:
            citations = [c for c in citations if isinstance(c, dict) and c.get("pillar") == pillar]
        api_citations = await client.get_site_citations(site_id=site_id, pillar=pillar or None)
        layers = await client.get_overlay_layers()
        return {
            "source": "GridAtlas Citations & Layer Registry",
            "status": "verified",
            "siteCitations": citations,
            "registryCitations": api_citations,
            "overlayLayers": layers,
        }

    return {
        "get_site_mcda_baseline": get_site_mcda_baseline,
        "get_site_citations_and_layers": get_site_citations_and_layers,
    }
