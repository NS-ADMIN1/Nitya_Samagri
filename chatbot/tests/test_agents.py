"""The agents and the graph's routing, with a scripted fake model (no API key needed)."""

from src.agents.action import action_node
from src.agents.reviewer import reviewer_node
from src.agents.triage import triage_node
from src.graph import HANDOVER_MESSAGE, MAX_REVISIONS, escalate_node, route_after_action, route_after_review, route_after_triage
from src.tools import Toolbox

from .conftest import FakeLLM, text_block, tool_block

BASE = {"question": "Where is my order?", "history": [], "topic": "order", "logged_in": True, "trace": []}


def test_routing():
    assert route_after_triage({"wants_human": True}) == "escalate"
    assert route_after_triage({"wants_human": False}) == "research"
    assert route_after_action({"handover_reason": "unsure"}) == "escalate"
    assert route_after_action({"handover_reason": ""}) == "reviewer"
    assert route_after_review({"approved": True}) == "finalize"
    assert route_after_review({"approved": False, "revision_count": 1}) == "revise"
    assert route_after_review({"approved": False, "revision_count": MAX_REVISIONS}) == "escalate"


def test_escalation_message_is_kind_not_internal():
    out = escalate_node({"approved": False, "revision_count": 2, "review_feedback": "wrong date", "trace": []})
    assert out["final_response"] == HANDOVER_MESSAGE
    assert "QA" not in out["final_response"]
    assert out["escalated"] is True and "wrong date" in out["escalation_reason"]


def test_triage_falls_back_safely_on_bad_json():
    out = triage_node(dict(BASE), FakeLLM(triage="sure, it's about refunds"))
    assert out["category"] == "other" and out["urgency"] == "medium" and out["wants_human"] is False


def test_triage_reads_wants_human():
    out = triage_node(dict(BASE), FakeLLM(triage='```json\n{"category":"refund","urgency":"high","wants_human":true}\n```'))
    assert out == {**out, "category": "refund", "urgency": "high", "wants_human": True}


def test_reviewer_fails_closed_when_unreadable():
    out = reviewer_node({**BASE, "draft_response": "Hi"}, FakeLLM(reviews=["looks fine to me"]))
    assert out["approved"] is False and out["review_feedback"]


def test_action_runs_every_requested_tool(store, backend, who):
    caller = who("tok-asha")
    conversation = {"_id": "c1"}
    toolbox = Toolbox(backend, store, caller, conversation)
    llm = FakeLLM(
        action_script=[
            [tool_block("t1", "get_order", {"order_id": "NS-20261110-0002"}), tool_block("t2", "track_shipment", {"order_id": "NS-20261110-0002"})],
            [text_block("Your order NS-20261110-0002 is shipped with Delhivery and is in transit.")],
        ]
    )
    out = action_node(dict(BASE), llm, toolbox)
    assert out["draft_response"].startswith("Your order")
    assert len(out["tool_calls_made"]) == 2
    # both results went back to the model in one turn
    tool_results = llm.create_calls[1]["messages"][-1]["content"]
    assert [r["tool_use_id"] for r in tool_results] == ["t1", "t2"]
    assert out["handover_reason"] == ""


def test_action_hand_to_team(store, backend, who):
    toolbox = Toolbox(backend, store, who(), {"_id": "c1"})
    llm = FakeLLM(action_script=[[tool_block("t1", "hand_to_team", {"reason": "Policy not covered"})], [text_block("I will pass this on.")]])
    out = action_node({**BASE, "logged_in": False}, llm, toolbox)
    assert out["handover_reason"] == "Policy not covered"
    assert llm.create_calls[0]["tools"] == ["hand_to_team"]  # guests get no order tools
