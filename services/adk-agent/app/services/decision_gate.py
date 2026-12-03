from typing import Any

from app.schemas.investigation import (
    AuditorReport,
    DeterministicMcdaBlocker,
    DeterministicMcdaSummary,
    InvestigationDecision,
)

OPTIMAL_SCORE_THRESHOLD = 80.0


def _to_blocker_models(raw_items: Any) -> list[DeterministicMcdaBlocker | str]:
    if not isinstance(raw_items, list):
        return []
    result: list[DeterministicMcdaBlocker | str] = []
    for item in raw_items:
        if isinstance(item, dict) and "title" in item:
            result.append(DeterministicMcdaBlocker.model_validate(item))
        elif isinstance(item, str):
            result.append(item)
        else:
            result.append(str(item))
    return result


def build_mcda_summary(evaluation: dict[str, Any]) -> DeterministicMcdaSummary:
    """Build strict Pydantic summary directly from GridAtlas deterministic MCDA output."""
    return DeterministicMcdaSummary(
        composite_score=float(evaluation.get("compositeScore", 0.0)),
        tier=str(evaluation.get("tier", "Unknown")),
        disqualified=bool(evaluation.get("disqualified", False)),
        blockers=_to_blocker_models(evaluation.get("blockers", [])),
        warnings=_to_blocker_models(evaluation.get("warnings", [])),
    )


def evaluate_decision_gate(
    evaluation: dict[str, Any],
    auditor: AuditorReport,
) -> tuple[InvestigationDecision, str]:
    """Deterministic, non-overridable Decision Gate.

    AI agents and report synthesizers can NEVER override deterministic GridAtlas
    hard-stop compliance blockers or disqualification flags.
    """
    mcda = build_mcda_summary(evaluation)

    if mcda.disqualified or len(mcda.blockers) > 0:
        blocker_titles = [
            item.title if isinstance(item, DeterministicMcdaBlocker) else item
            for item in mcda.blockers
        ]
        summary_list = ", ".join(blocker_titles) if blocker_titles else "Deterministic eligibility rule failed"
        return (
            "Do Not Advance",
            f"Locked by deterministic GridAtlas hard-stop compliance rules ({summary_list}). "
            "AI findings cannot override legal or environmental disqualifiers.",
        )

    conditional_reasons: list[str] = []
    if len(mcda.warnings) > 0:
        warn_titles = [
            item.title if isinstance(item, DeterministicMcdaBlocker) else item
            for item in mcda.warnings
        ]
        conditional_reasons.append(f"MCDA advisories: {', '.join(warn_titles)}")

    if mcda.composite_score < OPTIMAL_SCORE_THRESHOLD:
        conditional_reasons.append(
            f"MCDA composite score {mcda.composite_score:.1f} is below optimal threshold ({OPTIMAL_SCORE_THRESHOLD:.0f})"
        )

    if len(auditor.contradictions) > 0:
        conditional_reasons.append(
            f"{len(auditor.contradictions)} cross-agent contradiction(s) flagged by Auditor"
        )

    if len(auditor.unsupported_claims) > 0:
        conditional_reasons.append(
            f"{len(auditor.unsupported_claims)} unsupported claim(s) flagged by Auditor"
        )

    if len(auditor.missing_sources) > 0:
        conditional_reasons.append(
            f"{len(auditor.missing_sources)} missing/unverified evidence source(s) flagged by Auditor"
        )

    if conditional_reasons:
        return (
            "Conditional",
            "Eligible under deterministic rules, but gated for remediation/verification: "
            + "; ".join(conditional_reasons)
            + ".",
        )

    return (
        "Advance",
        f"Deterministic MCDA score {mcda.composite_score:.1f} (Tier: {mcda.tier}) with zero hard-stop blockers, "
        "zero advisories, and full Auditor evidence clearance.",
    )
