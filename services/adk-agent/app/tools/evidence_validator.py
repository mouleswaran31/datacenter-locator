from datetime import date, datetime
from typing import Any

from app.schemas.investigation import AuditorReport, DomainAgentFinding


def _parse_iso_date(raw: str) -> date | None:
    try:
        return datetime.strptime(raw[:10], "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return None


def validate_investigation_evidence(
    site_profile: dict[str, Any],
    findings: dict[str, DomainAgentFinding],
    tool_statuses: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Deterministically verify source freshness, unconfigured tools, and blocker alignment."""
    site = site_profile.get("site", {})
    evaluation = site_profile.get("evaluation", {})
    citations = site.get("citations", []) if isinstance(site.get("citations"), list) else []

    contradictions: list[str] = []
    unsupported_claims: list[str] = []
    missing_sources: list[str] = []

    today = date.today()
    for cit in citations:
        if not isinstance(cit, dict):
            continue
        verified_at = _parse_iso_date(str(cit.get("verifiedAt", "")))
        if verified_at is None:
            missing_sources.append(
                f"Citation '{cit.get('sourceName', 'Unknown')}' lacks a valid verification date."
            )
        elif (today - verified_at).days > 365:
            missing_sources.append(
                f"Citation '{cit.get('sourceName', 'Unknown')}' is older than 365 days ({cit.get('verifiedAt')})."
            )

    for status_item in tool_statuses or []:
        if not isinstance(status_item, dict):
            continue
        status = str(status_item.get("status", ""))
        src_name = str(status_item.get("source", "External source"))
        if status in {"not_configured", "unavailable", "timeout", "rate_limited"}:
            msg = status_item.get("message") or status_item.get("error") or f"{src_name} status is {status}."
            missing_sources.append(f"{src_name} ({status}): {msg}")

    disqualified = bool(evaluation.get("disqualified", False))
    blockers = evaluation.get("blockers", []) if isinstance(evaluation.get("blockers"), list) else []

    optimistic_phrases = ("no blockers", "fully compliant", "unrestricted", "zero risk", "ready to advance")
    for key, finding in findings.items():
        if len(finding.verified_facts) > 0:
            verified_src_count = sum(
                1 for src in finding.sources if src.status.lower() in {"verified", "active", "primary"}
            )
            if verified_src_count == 0:
                unsupported_claims.append(
                    f"{finding.agent_name} listed {len(finding.verified_facts)} verified fact(s) without any verified source."
                )

        if disqualified or len(blockers) > 0:
            lowered = f"{finding.summary} {' '.join(finding.verified_facts)}".lower()
            if any(phrase in lowered for phrase in optimistic_phrases):
                contradictions.append(
                    f"{finding.agent_name} used unqualified approval language despite GridAtlas deterministic disqualification."
                )

        for gap in finding.missing_data:
            if gap not in missing_sources:
                missing_sources.append(f"[{key}] {gap}")

    water_finding = findings.get("water")
    legal_finding = findings.get("legal")
    water_capped = bool((site.get("legal") or {}).get("waterAllocationCapped", False))
    if water_capped and water_finding and "unrestricted" in water_finding.summary.lower():
        contradictions.append(
            "Water summary conflicts with GridAtlas legal record indicating capped municipal water allocation."
        )
    if water_finding and legal_finding and water_capped and "cap" not in legal_finding.summary.lower():
        if "cap" not in " ".join(legal_finding.verified_facts).lower():
            contradictions.append(
                "Legal agent omitted active municipal water-allocation cap flagged in site profile."
            )

    dedup_contradictions = list(dict.fromkeys(contradictions))
    dedup_unsupported = list(dict.fromkeys(unsupported_claims))
    dedup_missing = list(dict.fromkeys(missing_sources))

    quality = (
        "Low"
        if dedup_contradictions or len(dedup_unsupported) >= 2
        else "Moderate"
        if dedup_unsupported or dedup_missing
        else "High"
    )

    return {
        "contradictions": dedup_contradictions,
        "unsupportedClaims": dedup_unsupported,
        "missingSources": dedup_missing,
        "overallEvidenceQuality": quality,
    }


def merge_auditor_with_validation(
    auditor: AuditorReport,
    validation: dict[str, Any],
) -> AuditorReport:
    """Ensure deterministic validator gaps & contradictions are always preserved in AuditorReport."""
    contradictions = list(dict.fromkeys([*auditor.contradictions, *validation.get("contradictions", [])]))
    unsupported = list(dict.fromkeys([*auditor.unsupported_claims, *validation.get("unsupportedClaims", [])]))
    missing = list(dict.fromkeys([*auditor.missing_sources, *validation.get("missingSources", [])]))

    quality = auditor.overall_evidence_quality
    if contradictions and quality.lower() == "high":
        quality = "Moderate"
    elif (unsupported or missing) and quality.lower() == "high":
        quality = "Moderate-High"

    return AuditorReport(
        contradictions=contradictions,
        unsupported_claims=unsupported,
        missing_sources=missing,
        overall_evidence_quality=quality,
        summary=auditor.summary,
    )
