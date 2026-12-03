from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


def to_camel(name: str) -> str:
    parts = name.split("_")
    return parts[0] + "".join(part.capitalize() for part in parts[1:])


class CamelModel(BaseModel):
    """Base schema supporting snake_case in Python and camelCase in JSON."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )


CoolingStrategy = Literal["air_economizer", "closed_loop_liquid", "evaporative"]
InvestigationDecision = Literal["Advance", "Conditional", "Do Not Advance"]


class WeightProfileInput(CamelModel):
    environmental: float = Field(ge=0, le=100)
    legal: float = Field(ge=0, le=100)
    geographical: float = Field(ge=0, le=100)
    community: float = Field(ge=0, le=100)


class InvestigationRequest(CamelModel):
    site_id: str = Field(min_length=1, max_length=128)
    required_mw: float = Field(default=40.0, gt=0, le=1000)
    cooling_strategy: CoolingStrategy = "closed_loop_liquid"
    strict_flood_exclusion: bool = True
    weights: WeightProfileInput | None = None


class AgentSource(CamelModel):
    name: str
    type: str
    status: str


class DomainAgentFinding(CamelModel):
    agent_name: str
    summary: str
    confidence: float = Field(ge=0.0, le=1.0)
    verified_facts: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    missing_data: list[str] = Field(default_factory=list)
    sources: list[AgentSource] = Field(default_factory=list)


class AuditorReport(CamelModel):
    contradictions: list[str] = Field(default_factory=list)
    unsupported_claims: list[str] = Field(default_factory=list)
    missing_sources: list[str] = Field(default_factory=list)
    overall_evidence_quality: str
    summary: str


class FinalSiteReport(CamelModel):
    executive_summary: str
    key_risks: list[str] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)


class DeterministicMcdaBlocker(CamelModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")

    code: str | None = None
    pillar: str | None = None
    severity: str | None = None
    title: str
    detail: str | None = None


class DeterministicMcdaSummary(CamelModel):
    composite_score: float = Field(ge=0.0, le=100.0)
    tier: str
    disqualified: bool
    blockers: list[DeterministicMcdaBlocker | str] = Field(default_factory=list)
    warnings: list[DeterministicMcdaBlocker | str] = Field(default_factory=list)


class AgentProgressStep(CamelModel):
    agent: str
    status: str
    duration_ms: int = Field(ge=0)


class AgentFindingsBundle(CamelModel):
    water: DomainAgentFinding
    environmental: DomainAgentFinding
    legal: DomainAgentFinding
    community: DomainAgentFinding


class InvestigationData(CamelModel):
    site_id: str
    site_name: str
    generated_at: str
    decision: InvestigationDecision
    decision_reason: str
    deterministic_mcda: DeterministicMcdaSummary
    progress: list[AgentProgressStep]
    agent_findings: AgentFindingsBundle
    auditor: AuditorReport
    final_report: FinalSiteReport


class InvestigationResponse(CamelModel):
    data: InvestigationData


class ErrorDetailItem(CamelModel):
    field: str
    message: str
    code: str


class ApiErrorBody(CamelModel):
    code: str
    message: str
    details: list[ErrorDetailItem] | None = None


class ApiErrorResponse(CamelModel):
    error: ApiErrorBody
