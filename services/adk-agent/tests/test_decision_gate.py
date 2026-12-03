from app.schemas.investigation import AuditorReport
from app.services.decision_gate import evaluate_decision_gate


def _clean_auditor() -> AuditorReport:
    return AuditorReport(
        contradictions=[],
        unsupported_claims=[],
        missing_sources=[],
        overall_evidence_quality="High",
        summary="All sources verified.",
    )


def test_decision_gate_locks_disqualified_site_to_do_not_advance() -> None:
    decision, reason = evaluate_decision_gate(
        {
            "compositeScore": 0,
            "tier": "Disqualified",
            "disqualified": True,
            "blockers": [{"code": "FLOOD_100YR", "title": "100-Year Floodplain Exclusion"}],
            "warnings": [],
        },
        _clean_auditor(),
    )
    assert decision == "Do Not Advance"
    assert "100-Year Floodplain Exclusion" in reason


def test_decision_gate_returns_conditional_on_auditor_or_score_below_80() -> None:
    decision_low_score, _ = evaluate_decision_gate(
        {"compositeScore": 76.5, "tier": "Viable", "disqualified": False, "blockers": [], "warnings": []},
        _clean_auditor(),
    )
    assert decision_low_score == "Conditional"

    decision_auditor_gap, reason = evaluate_decision_gate(
        {"compositeScore": 91.0, "tier": "Optimal", "disqualified": False, "blockers": [], "warnings": []},
        AuditorReport(
            contradictions=["Conflicting water claim"],
            unsupported_claims=[],
            missing_sources=[],
            overall_evidence_quality="Moderate",
            summary="Conflict.",
        ),
    )
    assert decision_auditor_gap == "Conditional"
    assert "contradiction" in reason.lower()


def test_decision_gate_returns_advance_only_when_clean_and_optimal() -> None:
    decision, reason = evaluate_decision_gate(
        {"compositeScore": 88.2, "tier": "Optimal", "disqualified": False, "blockers": [], "warnings": []},
        _clean_auditor(),
    )
    assert decision == "Advance"
    assert "88.2" in reason
