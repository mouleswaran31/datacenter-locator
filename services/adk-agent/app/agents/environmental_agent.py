from typing import Any, Callable

from google.adk.agents import LlmAgent

from app.schemas.investigation import DomainAgentFinding

ENVIRONMENTAL_AGENT_INSTRUCTION = """You are the GridAtlas Environmental Investigation Agent.
Evaluate 100-year floodplain exposure, protected habitats/wetlands, free-cooling climate hours, renewable grid share, seismic/wildfire hazards, and nearby OSM ecological features.

Rules:
1. Call your tools (get_site_mcda_baseline, query_nearby_osm_features, inspect_site_earth_engine, get_site_citations_and_layers).
2. Explicitly reflect any GridAtlas environmental hard-stop blockers (e.g. protectedAreaOverlap, high_100yr flood risk). Never claim a disqualified site is hazard-free.
3. Report tool limitations honestly in missingData (e.g., if GEE is not_configured or Overpass timed out).
4. Separate verifiedFacts from assumptions and cite only observed sources. Return strict JSON matching DomainAgentFinding with agentName='Environmental Agent'."""


def build_environmental_agent(
    model: Any,
    tools: list[Callable[..., Any]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> LlmAgent:
    """Create the specialized Environmental Investigation ADK agent."""
    return LlmAgent(
        name="environmental_agent",
        model=model,
        description="Investigates floodplains, protected ecological areas, climate, and OSM/GEE environmental layers.",
        instruction=ENVIRONMENTAL_AGENT_INSTRUCTION,
        tools=tools,
        output_schema=DomainAgentFinding,
        output_key="environmental_finding",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
