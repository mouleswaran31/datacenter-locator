from datetime import date, datetime
from typing import Any

import httpx

from app.config import Settings, get_settings

COOLING_WATER_L_PER_KWH_ESTIMATE = {
    "air_economizer": 0.08,
    "closed_loop_liquid": 0.18,
    "evaporative": 1.65,
}


def _stale_citation_warnings(verified_dates: list[str] | None) -> list[str]:
    if not verified_dates:
        return ["No verified water citation timestamp recorded in site profile."]
    warnings: list[str] = []
    today = date.today()
    for raw in verified_dates:
        try:
            parsed = datetime.strptime(raw[:10], "%Y-%m-%d").date()
            age_days = (today - parsed).days
            if age_days > 180:
                warnings.append(f"Water/hydrological citation dated {raw} is {age_days} days old (>180 days).")
        except ValueError:
            warnings.append(f"Unparseable water citation verification date '{raw}'.")
    return warnings


async def assess_water_telemetry(
    latitude: float,
    longitude: float,
    water_stress_index: float,
    water_allocation_capped: bool,
    cooling_strategy: str = "closed_loop_liquid",
    required_mw: float = 40.0,
    verified_dates: list[str] | None = None,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Combine GridAtlas water baseline with live Open-Meteo hydrology/climate forecast."""
    cfg = settings or get_settings()
    est_wue = COOLING_WATER_L_PER_KWH_ESTIMATE.get(cooling_strategy, 0.25)
    daily_m3_estimate = round((required_mw * 1000.0 * 24.0 * est_wue) / 1000.0, 1)

    open_meteo_status = "verified"
    open_meteo_error: str | None = None
    forecast_summary: dict[str, Any] | None = None

    params = {
        "latitude": str(latitude),
        "longitude": str(longitude),
        "daily": "precipitation_sum,et0_fao_evapotranspiration,temperature_2m_max",
        "forecast_days": "7",
        "timezone": "UTC",
    }

    try:
        async with httpx.AsyncClient(timeout=cfg.http_timeout_seconds) as client:
            response = await client.get(
                cfg.open_meteo_api_url,
                params=params,
                headers={"Accept": "application/json"},
            )
        if response.status_code >= 400:
            open_meteo_status = "unavailable"
            open_meteo_error = f"Open-Meteo returned HTTP {response.status_code}."
        else:
            daily = response.json().get("daily", {})
            precip = [v for v in (daily.get("precipitation_sum") or []) if isinstance(v, (int, float))]
            et0 = [
                v for v in (daily.get("et0_fao_evapotranspiration") or []) if isinstance(v, (int, float))
            ]
            tmax = [v for v in (daily.get("temperature_2m_max") or []) if isinstance(v, (int, float))]
            forecast_summary = {
                "sevenDayPrecipitationMm": round(sum(precip), 2) if precip else None,
                "sevenDayEvapotranspirationMm": round(sum(et0), 2) if et0 else None,
                "peakMaxTempC": round(max(tmax), 1) if tmax else None,
            }
    except httpx.TimeoutException:
        open_meteo_status = "timeout"
        open_meteo_error = "Open-Meteo API timed out."
    except (httpx.RequestError, ValueError) as exc:
        open_meteo_status = "unavailable"
        open_meteo_error = f"Open-Meteo telemetry unavailable: {exc}"

    missing_gaps: list[str] = _stale_citation_warnings(verified_dates)
    if water_allocation_capped:
        missing_gaps.append("Municipal groundwater/surface water allocation permit cap restricts cooling draw.")
    else:
        missing_gaps.append("Written municipal water utility volumetric allocation contract not yet attached.")
    if open_meteo_status != "verified" and open_meteo_error:
        missing_gaps.append(open_meteo_error)

    return {
        "source": "WRI Aqueduct Baseline & Open-Meteo Telemetry",
        "status": open_meteo_status,
        "error": open_meteo_error,
        "waterStressIndex": water_stress_index,
        "stressCategory": (
            "Extremely High"
            if water_stress_index >= 4.0
            else "High"
            if water_stress_index >= 3.0
            else "Medium-High"
            if water_stress_index >= 2.0
            else "Low-Moderate"
        ),
        "waterAllocationCapped": water_allocation_capped,
        "coolingStrategy": cooling_strategy,
        "estimatedDailyWaterM3": daily_m3_estimate,
        "openMeteo7DayForecast": forecast_summary,
        "missingOrStaleFlags": missing_gaps,
    }
