import json
from functools import lru_cache
from pathlib import Path
from typing import Any

CORPUS_PATH = Path(__file__).resolve().parent.parent / "data" / "regulatory_corpus.json"


@lru_cache(maxsize=1)
def _load_corpus() -> dict[str, dict[str, str]]:
    with CORPUS_PATH.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    return data if isinstance(data, dict) else {}


def retrieve_regulatory_context(
    country: str,
    zoning_status: str,
    eia_required: bool,
    est_permitting_months: int,
    water_allocation_capped: bool,
    data_sovereignty_tier: str,
    regulatory_notes: str = "",
) -> dict[str, Any]:
    """Retrieve jurisdiction statutes and separate verified regulations from assumptions."""
    corpus = _load_corpus()
    matched = corpus.get(country)
    corpus_fallback = matched is None
    statutes = matched or corpus.get("global_default", {})

    verified_regulations: list[str] = [
        f"Jurisdiction baseline ({statutes.get('jurisdiction', country)}): {statutes.get('zoning_energy', '')}",
        f"Water regulation: {statutes.get('water_regulations', '')}",
        f"Environmental / EIA statute: {statutes.get('environmental_eia', '')}",
        f"Data sovereignty framework: {statutes.get('data_sovereignty', '')}",
    ]
    if regulatory_notes.strip():
        verified_regulations.append(f"GridAtlas site legal record: {regulatory_notes.strip()}")

    assumptions: list[str] = [
        f"Estimated {est_permitting_months}-month permitting timeline assumes complete EIA/utility submission with no appeals.",
    ]
    if eia_required:
        assumptions.append("Assumes statutory EIA public-comment mitigation conditions can be satisfied without design downscaling.")
    if data_sovereignty_tier != "aligned":
        assumptions.append(f"Data sovereignty tier '{data_sovereignty_tier}' assumes customer workload localization clearance.")

    missing_items: list[str] = []
    if corpus_fallback:
        missing_items.append(
            f"Jurisdiction-specific statutory corpus entry absent for '{country}'; applied global baseline."
        )
    if zoning_status == "mixed_rezoning_required":
        missing_items.append("Municipal rezoning approval decree is pending verification.")
    if water_allocation_capped:
        missing_items.append("Statutory waiver or closed-loop alternative confirmation needed for water cap.")

    return {
        "source": "GridAtlas Legal Corpus & Site Statute Record",
        "status": "partial" if corpus_fallback else "verified",
        "country": country,
        "zoningStatus": zoning_status,
        "eiaRequired": eia_required,
        "estPermittingMonths": est_permitting_months,
        "corpusFallback": corpus_fallback,
        "verifiedRegulations": [item for item in verified_regulations if item.strip()],
        "assumptionsRequiringLegalSignOff": assumptions,
        "missingRegulatoryRecords": missing_items,
    }
