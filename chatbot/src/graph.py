"""
Wires the four agents into a LangGraph StateGraph (from Ticketresolver):

    triage ──▶ research ──▶ action ──▶ reviewer ──▶ finalize ──▶ END
      │                       │  ▲         │
      │                       │  └─revise──┤ (not approved, revisions left)
      │                       │            │
      └── wants a person ─────┴─ handover ─┴─ max revisions ──▶ escalate ──▶ END

What changed from Ticketresolver:
  - triage can send a chat straight to a person (asked for one, upset, safety)
  - the Action agent can hand over by itself (hand_to_team tool)
  - escalating tells the customer kindly that the team will reply here,
    instead of showing an internal "did not pass QA" message

The routing functions are plain Python so they can be tested without
LangGraph; `build_graph` imports LangGraph only when the graph is built.
"""

from __future__ import annotations

from typing import Any

from .agents.action import action_node
from .agents.researcher import research_node
from .agents.reviewer import reviewer_node
from .agents.triage import triage_node
from .llm import LLM
from .state import ChatState, log
from .tools import Toolbox

MAX_REVISIONS = 2

HANDOVER_MESSAGE = (
    "I am passing this to our team so a person can look into it. "
    "They will reply here in this chat."
)


def route_after_triage(state: ChatState) -> str:
    return "escalate" if state.get("wants_human") else "research"


def route_after_action(state: ChatState) -> str:
    return "escalate" if state.get("handover_reason") else "reviewer"


def route_after_review(state: ChatState) -> str:
    if state.get("approved"):
        return "finalize"
    if state.get("revision_count", 0) >= MAX_REVISIONS:
        return "escalate"
    return "revise"


def finalize_node(state: ChatState) -> dict:
    return {
        "final_response": state.get("draft_response", ""),
        "escalated": False,
        "trace": log(state, "[Orchestrator] reply approved"),
    }


def escalate_node(state: ChatState) -> dict:
    if state.get("handover_reason"):
        reason = state["handover_reason"]
    elif state.get("wants_human"):
        reason = "The customer asked for a person, or the message needs one (triage)."
    else:
        reason = f"The reply did not pass review after {MAX_REVISIONS} attempts: {state.get('review_feedback', '')}"
    return {
        "final_response": HANDOVER_MESSAGE,
        "escalated": True,
        "escalation_reason": reason,
        "trace": log(state, f"[Orchestrator] handing over to the team: {reason}"),
    }


def build_graph(llm: LLM, toolbox: Toolbox) -> Any:
    """Compiles the graph for one message (the toolbox carries that customer's login)."""
    from langgraph.graph import END, StateGraph

    graph = StateGraph(ChatState)
    graph.add_node("triage", lambda s: triage_node(s, llm))
    graph.add_node("research", research_node)
    graph.add_node("action", lambda s: action_node(s, llm, toolbox))
    graph.add_node("reviewer", lambda s: reviewer_node(s, llm))
    graph.add_node("finalize", finalize_node)
    graph.add_node("escalate", escalate_node)

    graph.set_entry_point("triage")
    graph.add_conditional_edges("triage", route_after_triage, {"research": "research", "escalate": "escalate"})
    graph.add_edge("research", "action")
    graph.add_conditional_edges("action", route_after_action, {"reviewer": "reviewer", "escalate": "escalate"})
    graph.add_conditional_edges(
        "reviewer",
        route_after_review,
        {"finalize": "finalize", "revise": "action", "escalate": "escalate"},
    )
    graph.add_edge("finalize", END)
    graph.add_edge("escalate", END)
    return graph.compile()


def run_agents(state: ChatState, llm: LLM, toolbox: Toolbox) -> ChatState:
    """Runs one customer message through the agents and returns the final state."""
    initial: ChatState = {"revision_count": 0, "tool_calls_made": [], "trace": [], "handover_reason": "", **state}
    return build_graph(llm, toolbox).invoke(initial)
