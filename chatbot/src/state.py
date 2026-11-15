"""
Shared state that flows through the agent graph for ONE customer message.

Adapted from Ticketresolver's TicketState: instead of a single ticket it
carries the latest customer message plus the conversation so far, what the
chat is about (topic, order), and what the agents did — including requests
raised for the team and whether the chat must go to a person.

Each node returns a partial dict of updates; LangGraph merges them in.
"""

from __future__ import annotations

from typing import List, TypedDict


class HistoryItem(TypedDict):
    role: str  # customer | assistant | team
    text: str


class ChatState(TypedDict, total=False):
    # ---- input ----
    question: str                 # the latest customer message
    history: List[HistoryItem]    # earlier messages in this chat, oldest first
    topic: str                    # order | return | payment | product | other
    order_id: str                 # the order the chat is about, if any
    logged_in: bool               # guests cannot look up orders
    customer_name: str

    # ---- Triage ----
    category: str                 # order_status | return | refund | payment | product | account | other
    urgency: str                  # low | medium | high
    wants_human: bool             # asked for a person, or must not be auto-answered

    # ---- Research ----
    kb_matches: List[str]

    # ---- Action ----
    draft_response: str
    tool_calls_made: List[str]
    revision_count: int
    handover_reason: str          # set when the Action agent decided a person must take over

    # ---- Reviewer ----
    review_feedback: str
    approved: bool

    # ---- final ----
    final_response: str
    escalated: bool
    escalation_reason: str

    # ---- observability ----
    trace: List[str]


def log(state: ChatState, message: str) -> List[str]:
    """Append a message to the trace and return the updated list."""
    trace = list(state.get("trace", []))
    trace.append(message)
    return trace
