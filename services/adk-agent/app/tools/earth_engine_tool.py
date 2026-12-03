from pathlib import Path
from typing import Any

from app.config import Settings, get_settings


def inspect_earth_engine_layer(
    latitude: float,
    longitude: float,
    buffer_km: float = 5.0,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Optional Google Earth Engine adapter.

    Never fabricates satellite metrics: returns status='not_configured' when GEE
    credentials, project ID, or earthengine-api are not present.
    """
    cfg = settings or get_settings()
    project = cfg.gee_project.strip()
    creds_path = cfg.google_application_credentials.strip()

    if not project or not creds_path:
        return {
            "source": "Google Earth Engine",
            "status": "not_configured",
            "coordinates": {"latitude": latitude, "longitude": longitude, "bufferKm": buffer_km},
            "metrics": None,
            "message": (
                "Google Earth Engine not configured (GEE_PROJECT or GOOGLE_APPLICATION_CREDENTIALS unset); "
                "satellite surface-water and land-cover metrics omitted rather than fabricated."
            ),
        }

    if not Path(creds_path).is_file():
        return {
            "source": "Google Earth Engine",
            "status": "not_configured",
            "coordinates": {"latitude": latitude, "longitude": longitude, "bufferKm": buffer_km},
            "metrics": None,
            "message": "GOOGLE_APPLICATION_CREDENTIALS file path not found on host; GEE telemetry unavailable.",
        }

    try:
        import ee  # type: ignore[import-not-found]
    except ImportError:
        return {
            "source": "Google Earth Engine",
            "status": "not_configured",
            "coordinates": {"latitude": latitude, "longitude": longitude, "bufferKm": buffer_km},
            "metrics": None,
            "message": "earthengine-api package is not installed; GEE telemetry skipped.",
        }

    try:
        ee.Initialize(project=project)
        point = ee.Geometry.Point([longitude, latitude]).buffer(max(500.0, buffer_km * 1000.0))
        jrc = ee.Image("JRC/GSW1_4/GlobalSurfaceWater").select("occurrence")
        stats = jrc.reduceRegion(
            reducer=ee.Reducer.mean(),
            geometry=point,
            scale=30,
            maxPixels=1_000_000,
        ).getInfo()
        return {
            "source": "Google Earth Engine (JRC Global Surface Water)",
            "status": "verified",
            "coordinates": {"latitude": latitude, "longitude": longitude, "bufferKm": buffer_km},
            "metrics": {
                "surfaceWaterOccurrenceMeanPct": stats.get("occurrence"),
            },
            "message": "Earth Engine surface-water occurrence statistic retrieved.",
        }
    except Exception as exc:  # pragma: no cover - requires live GEE service account
        return {
            "source": "Google Earth Engine",
            "status": "unavailable",
            "coordinates": {"latitude": latitude, "longitude": longitude, "bufferKm": buffer_km},
            "metrics": None,
            "message": f"Google Earth Engine query failed cleanly: {exc}",
        }
