"""The full LangGraph graph with a fake model (needs langgraph: pip install -r requirements-dev.txt)."""

import pytest

pytest.importorskip("langgraph")

from src.graph import HANDOVER_MESSAGE, MAX_REVISIONS, build_graph, run_agents  # noqa: E402
from src.tools import Toolbox  # noqa: E402

from .conftest import FakeLLM, text_block, tool_block  # noqa: E402

STATE = {"question": "Where is my order NS-20261110-0002?", "history": [], "topic": "order", "logged_in": True}


def test_graph_has_the_expected_nodes(store, backend, who):
    app = build_graph(FakeLLM(), Toolbox(backend, store, who("tok-asha"), {"_id": "c1"}))
    assert {"triage", "research", "action", "reviewer", "finalize", "escalate"} <= set(app.get_graph().nodes.keys())


def test_approved_reply(store, backend, who):
    llm = FakeLLM(action_script=[[tool_block("t1", "get_order", {"order_id": "NS-20261110-0002"})], [text_block("It is shipped.")]])
    out = run_agents(dict(STATE), llm, Toolbox(backend, store, who("tok-asha"), {"_id": "c1"}))
    assert out["final_response"] == "It is shipped." and out["escalated"] is False


def test_revision_limit_escalates(store, backend, who):
    llm = FakeLLM(reviews=['{"approved": false, "feedback": "made up a date"}'])
    out = run_agents(dict(STATE), llm, Toolbox(backend, store, who("tok-asha"), {"_id": "c1"}))
    assert out["escalated"] is True and out["final_response"] == HANDOVER_MESSAGE
    assert out["revision_count"] == MAX_REVISIONS


def test_wants_human_skips_the_other_agents(store, backend, who):
    llm = FakeLLM(triage='{"category":"other","urgency":"high","wants_human":true}')
    out = run_agents(dict(STATE), llm, Toolbox(backend, store, who("tok-asha"), {"_id": "c1"}))
    assert out["escalated"] is True and llm.create_calls == []
