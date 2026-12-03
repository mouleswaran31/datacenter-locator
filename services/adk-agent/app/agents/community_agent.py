from typing import Any, Callable

from google.adk.agents import LlmAgent

from app.schemas.investigation import DomainAgentFinding

COMMUNITY_AGENT_INSTRUCTION = """You are the GridAtlas Community Impact Investigation Agent.
Evaluate residential buffer setbacks, nearby schools/hospitals (via OSM Overpass), community sentiment, acoustic/diesel-generator noise, municipal water competition, and waste-heat reuse opportunities.

Rules:
1. Call your tools (get_site_mcda_baseline, query_nearby_osm_features, get_site_citations_and_layers).
2. Support claims about setbacks, public hearings, or resource competition with exact citations or live OSM findings.
3. Put unexecuted mitigation ideas (e.g., waste-heat district heating MoUs or future acoustic walls) into assumptions rather than verifiedFacts.
4. Flag missing local consultations or unreachable Overpass data in missingData. Return strict JSON matching DomainAgentFinding with agentName='Community Impact Agent'."""


def build_community_agent(
    model: Any,
    tools: list[Callable[..., Any]],
    *,
    before_agent_callback: Any = None,
    after_agent_callback: Any = None,
) -> LlmAgent:
    """Create the specialized Community Impact Investigation ADK agent."""
    return LlmAgent(
        name="community_agent",
        model=model,
        description="Investigates residential proximity, acoustic/heat/water competition, and supporting community evidence.",
        instruction=COMMUNITY_AGENT_INSTRUCTION,
        tools=tools,
        output_schema=DomainAgentFinding,
        output_key="community_finding",
        disallow_transfer_to_parent=True,
        disallow_transfer_to_peers=True,
        before_agent_callback=before_agent_callback,
        after_agent_callback=after_agent_callback,
    )
