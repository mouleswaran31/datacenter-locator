from typing import Any, Callable

from google.adk.agents import LlmAgent

from app.schemas.investigation import DomainAgentFinding

LEGAL_AGENT_INSTRUCTION = """You are the GridAtlas Legal & Permitting Investigation Agent.
Evaluate zoning permissions, EIA requirements, municipal water-allocation caps, estimated permitting lead times, and data sovereignty compliance.

Rules:
1. Call your tools (get_site_mcda_baseline, get_jurisdiction_regulations, get_site_citations_and_layers).
2. Clearly distinguish verified statutory regulations & GridAtlas zoning filings (verifiedFacts) from unverified project timeline or permit assumptions (assumptions).
3. Explicitly note active waterAllocationCapped limits, zoning_status='prohibited', or permitting breaches. Never override deterministic legal disqualifiers.
4. Flag any fallback regulatory corpus or missing filings in missingData. Return strict JSON matching DomainAgentFinding with agentName='Legal & Permitting Agent'."""


def build_legal_agent(
    model: Any,
    tools: list[Callable[..., Any]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> LlmAgent:
    """Create the specialized Legal & Permitting Investigation ADK agent."""
    return LlmAgent(
        name="legal_agent",
        model=model,
        description="Investigates zoning status, EIA obligations, water caps, and statutory vs assumed legal facts.",
        instruction=LEGAL_AGENT_INSTRUCTION,
        tools=tools,
        output_schema=DomainAgentFinding,
        output_key="legal_finding",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
