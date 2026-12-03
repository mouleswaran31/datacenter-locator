from typing import Any

import httpx

from app.config import Settings, get_settings


def _classify_osm_elements(elements: list[dict[str, Any]]) -> dict[str, Any]:
    power_features: list[str] = []
    protected_or_water: list[str] = []
    community_receptors: list[str] = []

    for el in elements:
        tags = el.get("tags") or {}
        if not isinstance(tags, dict):
            continue
        name = tags.get("name") or tags.get("operator") or f"osm-{el.get('type', 'node')}-{el.get('id', '')}"

        if tags.get("power") in {"substation", "plant", "line"}:
            power_features.append(str(name))
        if (
            tags.get("boundary") == "protected_area"
            or tags.get("leisure") == "nature_reserve"
            or tags.get("natural") in {"wetland", "water"}
        ):
            protected_or_water.append(str(name))
        if (
            tags.get("amenity") in {"school", "hospital", "clinic", "university"}
            or tags.get("landuse") == "residential"
        ):
            community_receptors.append(str(name))

    return {
        "totalElements": len(elements),
        "powerInfrastructureCount": len(power_features),
        "powerSampleNames": power_features[:5],
        "protectedOrWaterCount": len(protected_or_water),
        "protectedOrWaterSampleNames": protected_or_water[:5],
        "communityReceptorsCount": len(community_receptors),
        "communityReceptorSampleNames": community_receptors[:5],
    }


async def query_osm_overpass(
    latitude: float,
    longitude: float,
    radius_m: int = 3000,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Query OpenStreetMap Overpass API around coordinates with bounded timeout and honest errors."""
    cfg = settings or get_settings()
    bounded_radius = max(500, min(int(radius_m), 10000))
    query = (
        f"[out:json][timeout:10];("
        f'node(around:{bounded_radius},{latitude},{longitude})["power"="substation"];'
        f'way(around:{bounded_radius},{latitude},{longitude})["power"="substation"];'
        f'way(around:{bounded_radius},{latitude},{longitude})["boundary"="protected_area"];'
        f'way(around:{bounded_radius},{latitude},{longitude})["natural"~"^(water|wetland)$"];'
        f'node(around:{bounded_radius},{latitude},{longitude})["amenity"~"^(school|hospital)$"];'
        f'way(around:{bounded_radius},{latitude},{longitude})["landuse"="residential"];'
        f");out tags center 60;"
    )

    try:
        async with httpx.AsyncClient(timeout=cfg.overpass_timeout_seconds) as client:
            response = await client.post(
                cfg.overpass_api_url,
                data={"data": query},
                headers={
                    "Accept": "application/json",
                    "User-Agent": "GridAtlas-ADK-Agent/0.1 (site-due-diligence)",
                },
            )
    except httpx.TimeoutException:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "timeout",
            "radiusMeters": bounded_radius,
            "error": "Overpass API request timed out; OSM proximity could not be verified live.",
            "summary": None,
        }
    except httpx.RequestError as exc:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "unavailable",
            "radiusMeters": bounded_radius,
            "error": f"Overpass API unreachable: {exc}",
            "summary": None,
        }

    if response.status_code == 429:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "rate_limited",
            "radiusMeters": bounded_radius,
            "error": "Overpass API rate-limited (HTTP 429); retry later for live OSM proximity.",
            "summary": None,
        }
    if response.status_code >= 400:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "unavailable",
            "radiusMeters": bounded_radius,
            "error": f"Overpass API returned HTTP {response.status_code}.",
            "summary": None,
        }

    try:
        payload = response.json()
        elements = payload.get("elements", [])
        if not isinstance(elements, list):
            elements = []
    except ValueError:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "unavailable",
            "radiusMeters": bounded_radius,
            "error": "Overpass API returned malformed JSON.",
            "summary": None,
        }

    return {
        "source": "OpenStreetMap Overpass API",
        "status": "verified",
        "radiusMeters": bounded_radius,
        "error": None,
        "summary": _classify_osm_elements(elements),
    }
