from typing import Any, Callable

from google.adk.agents import LlmAgent

from app.schemas.investigation import DomainAgentFinding

WATER_AGENT_INSTRUCTION = """You are the GridAtlas Water Risk Investigation Agent.
Evaluate water availability, hydrological stress, cooling-tower draw, and seasonal drought exposure for the candidate data centre site.

Rules:
1. Call your tools (get_site_mcda_baseline, check_site_water_telemetry, inspect_site_earth_engine, get_site_citations_and_layers) before reaching conclusions.
2. Explicitly separate verified facts from engineering assumptions.
3. Flag missing, stale (>180 days), or unconfigured data (e.g., if Google Earth Engine returns not_configured or municipal permit caps are missing) in missingData.
4. Never fabricate telemetry numbers or citations. Return strict JSON matching DomainAgentFinding with agentName='Water Risk Agent'."""


def build_water_agent(
    model: Any,
    tools: list[Callable[..., Any]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> LlmAgent:
    """Create the specialized Water Risk Investigation ADK agent."""
    return LlmAgent(
        name="water_agent",
        model=model,
        description="Investigates basin water stress, cooling water demand, and outdated/missing hydrological data.",
        instruction=WATER_AGENT_INSTRUCTION,
        tools=tools,
        output_schema=DomainAgentFinding,
        output_key="water_finding",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
