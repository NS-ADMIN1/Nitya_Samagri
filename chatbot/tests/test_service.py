"""The chat rules end to end, with the agents replaced by a scripted resolver."""

import pytest

from src.auth import AuthError
from src.backend_client import BackendError
from src.graph import HANDOVER_MESSAGE
from src.service import ServiceError

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100


def roles(thread):
    return [m["role"] for m in thread["messages"]]


# ── customers ────────────────────────────────────────────────────────────────

def test_guest_gets_a_token_and_only_they_can_read_the_chat(service, who):
    started = service.start(who(), "product", None, None)
    token = started["guestToken"]
    chat_id = started["conversation"]["id"]
    assert started["conversation"]["ref"].startswith("ST-20261114-")
    assert roles(started) == ["bot"]  # greeting, no AI call needed

    assert service.get(who(guest=token), chat_id)["conversation"]["id"] == chat_id
    with pytest.raises(ServiceError) as err:
        service.get(who(guest="f" * 64), chat_id)
    assert err.value.status == 404
    with pytest.raises(ServiceError):
        service.get(who("tok-asha"), chat_id)


def test_guest_reuses_their_token_for_a_second_chat(service, who):
    token = service.start(who(), "other", None, None)["guestToken"]
    second = service.start(who(guest=token), "other", None, None)
    assert "guestToken" not in second
    assert service.get(who(guest=token), second["conversation"]["id"])


def test_customer_can_only_start_a_chat_about_their_own_order(service, who):
    with pytest.raises(ServiceError) as err:
        service.start(who("tok-asha"), "order", "NS-20261105-0003", None)  # Ravi's
    assert err.value.status == 404
    with pytest.raises(ServiceError) as err:
        service.start(who(), "order", "NS-20261101-0001", None)  # guest with an order
    assert err.value.status == 400


def test_track_my_order_answers_straight_away(service, who, resolver):
    resolver.result = {"final_response": "Your order is shipped with Delhivery."}
    started = service.start(who("tok-asha"), "order", "NS-20261110-0002", None)
    assert roles(started) == ["bot"]
    assert started["messages"][0]["text"] == "Your order is shipped with Delhivery."
    state = resolver.states[0]
    assert state["order_id"] == "NS-20261110-0002" and state["logged_in"] is True
    assert "NS-20261110-0002" in state["question"]


def test_message_gets_an_assistant_reply_with_history(service, who, resolver):
    caller = who("tok-asha")
    chat = service.start(caller, "product", None, None)["conversation"]
    resolver.result = {"final_response": "Kapoor keeps best in a closed jar."}
    sent = service.send(caller, chat["id"], "How do I store kapoor?")
    assert roles(sent) == ["customer", "bot"]
    assert sent["conversation"]["status"] == "bot"
    assert resolver.states[-1]["history"] == [{"role": "assistant", "text": "Namaste! What would you like to know about our products or pooja kits?"}]


def test_handover_goes_to_the_team_and_notes_stay_hidden(service, who, resolver):
    caller = who("tok-asha")
    chat = service.start(caller, "other", None, None)["conversation"]
    resolver.result = {"final_response": HANDOVER_MESSAGE, "escalated": True, "escalation_reason": "Asked for a person", "urgency": "high"}
    sent = service.send(caller, chat["id"], "I want to talk to a person")
    assert sent["conversation"]["status"] == "waiting"
    assert "note" not in roles(service.get(caller, chat["id"]))

    staff = who("tok-support")
    detail = service.detail(staff, chat["id"])
    assert detail["conversation"]["priority"] == "high"
    assert any(m["role"] == "note" and "Asked for a person" in m["text"] for m in detail["messages"])

    # The assistant stays quiet once a person has it.
    calls = len(resolver.states)
    service.send(caller, chat["id"], "Hello?")
    assert len(resolver.states) == calls


def test_assistant_error_hands_over_instead_of_failing(service, who, resolver):
    caller = who("tok-asha")
    chat = service.start(caller, "other", None, None)["conversation"]
    resolver.raise_error = RuntimeError("provider down")
    sent = service.send(caller, chat["id"], "Hi")
    assert sent["messages"][-1]["text"] == HANDOVER_MESSAGE
    assert sent["conversation"]["status"] == "waiting"


def test_reply_limit_hands_over_without_calling_the_ai(store, backend, s3, resolver, who):
    from src.config import Settings
    from src.photos import PhotoStorage
    from src.service import ChatService

    svc = ChatService(store, backend, PhotoStorage("b", "r", 60, client=s3), Settings(max_bot_turns=1), resolver)
    caller = who("tok-asha")
    chat = svc.start(caller, "other", None, None)["conversation"]
    svc.send(caller, chat["id"], "one")
    calls = len(resolver.states)
    svc.store.update_conversation(chat["id"], {"status": "bot"})
    svc.send(caller, chat["id"], "two")
    assert len(resolver.states) == calls


def test_raised_request_waits_for_the_team(service, who, resolver):
    caller = who("tok-asha")
    chat = service.start(caller, "return", "NS-20261101-0001", None)["conversation"]

    def raise_request(state, toolbox):
        toolbox.execute("raise_return_or_refund_request", {"type": "return", "order_id": "NS-20261101-0001", "reason": "Crushed box"})

    resolver.on_call = raise_request
    resolver.result = {"final_response": "I have raised a return request; our team will review it here."}
    sent = service.send(caller, chat["id"], "The box arrived crushed, I want a replacement")
    assert sent["conversation"]["status"] == "waiting"

    staff = who("tok-support")
    request = service.detail(staff, chat["id"])["requests"][0]
    assert request["status"] == "pending" and request["type"] == "return"

    decided = service.decide(staff, request["id"], "approved", "Pickup tomorrow.")
    assert decided["request"]["status"] == "approved" and decided["request"]["decidedBy"] == "Neha Singh"
    thread = service.get(caller, chat["id"])
    assert thread["conversation"]["status"] == "agent"
    assert "approved" in thread["messages"][-1]["text"] and "Pickup tomorrow." in thread["messages"][-1]["text"]
    with pytest.raises(ServiceError) as err:
        service.decide(staff, request["id"], "rejected", None)
    assert err.value.status == 409


# ── refunds: approving a refund request sends the money ──────────────────────

def raise_request(service, who, resolver, kind, order_id, token="tok-asha"):
    """A customer chat in which the assistant raised a request; returns (chat, request)."""
    caller = who(token)
    chat = service.start(caller, "payment", order_id, None)["conversation"]
    resolver.on_call = lambda state, toolbox: toolbox.execute(
        "raise_return_or_refund_request", {"type": kind, "order_id": order_id, "reason": "Two packets were missing"}
    )
    resolver.result = {"final_response": "I have raised a request; our team will review it here."}
    service.send(caller, chat["id"], "Two packets were missing, please refund me")
    resolver.on_call = None
    request = service.detail(who("tok-admin"), chat["id"])["requests"][0]
    assert request["status"] == "pending" and request["type"] == kind and request["refund"] is None
    return chat, request


def test_approving_a_refund_request_sends_the_refund(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")

    decided = service.decide(who("tok-admin"), request["id"], "approved", None)["request"]

    assert backend.refunds == [
        {"orderId": "NS-20261101-0001", "amount": 499, "reason": f"Approved in help chat {chat['ref']} by Amit Admin", "by": "Amit Admin"}
    ]
    assert decided["status"] == "approved"
    assert decided["refund"]["status"] == "sent" and decided["refund"]["amount"] == 499 and decided["refund"]["by"] == "Amit Admin"
    told = service.get(who("tok-asha"), chat["id"])["messages"][-1]["text"]
    assert "approved" in told and "refund of ₹499 has been sent" in told

    with pytest.raises(ServiceError) as err:  # and never twice
        service.decide(who("tok-admin"), request["id"], "approved", None)
    assert err.value.status == 409 and len(backend.refunds) == 1


def test_a_part_refund_sends_only_that_amount(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")
    decided = service.decide(who("tok-admin"), request["id"], "approved", "For the two missing packets.", 120)["request"]
    assert backend.refunds[0]["amount"] == 120 and decided["refund"]["amount"] == 120
    told = service.get(who("tok-asha"), chat["id"])["messages"][-1]["text"]
    assert "₹120" in told and "For the two missing packets." in told

    for bad in (0, -5, "abc", True):
        with pytest.raises(ServiceError) as err:
            service.decide(who("tok-admin"), "any", "approved", None, bad)
        assert err.value.status == 400


def test_a_refund_that_does_not_go_through_approves_nothing(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")
    before = len(service.get(who("tok-asha"), chat["id"])["messages"])

    # Support may use the inbox, but the backend does not let that role refund.
    with pytest.raises(ServiceError) as err:
        service.decide(who("tok-support"), request["id"], "approved", None)
    assert err.value.status == 403 and "not allowed to send refunds" in err.value.message

    # The backend refuses for its own reason (here: the warehouse could not stop the parcel).
    backend.refund_error = BackendError(409, "This order is already with the warehouse and could not be stopped there")
    with pytest.raises(ServiceError) as err:
        service.decide(who("tok-admin"), request["id"], "approved", None)
    assert err.value.status == 409 and "already with the warehouse" in err.value.message

    # The payment gateway refused (the backend passes its reason on as a 502).
    backend.refund_error = BackendError(502, "Refund failed: Your account does not have enough balance")
    with pytest.raises(ServiceError) as err:
        service.decide(who("tok-admin"), request["id"], "approved", None)
    assert err.value.status == 409 and err.value.message == "The refund was not sent: Your account does not have enough balance"

    # The backend did not answer: unknown whether money moved, so say exactly that.
    backend.refund_error = BackendError(0, "timed out")
    with pytest.raises(ServiceError) as err:
        service.decide(who("tok-admin"), request["id"], "approved", None)
    assert err.value.status == 503 and "not certain" in err.value.message

    assert backend.refunds == []
    assert service.detail(who("tok-admin"), chat["id"])["requests"][0]["status"] == "pending"
    assert len(service.get(who("tok-asha"), chat["id"])["messages"]) == before  # the customer was told nothing

    # Still pending, so it can be approved once the problem is fixed — or rejected (no money).
    backend.refund_error = None
    assert service.decide(who("tok-admin"), request["id"], "approved", None)["request"]["refund"]["status"] == "sent"
    assert len(backend.refunds) == 1


def test_rejecting_a_refund_request_sends_nothing(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")
    decided = service.decide(who("tok-support"), request["id"], "rejected", "The parcel was delivered complete.")["request"]
    assert decided["status"] == "rejected" and decided["refund"] is None and backend.refunds == []


def test_an_order_refunded_already_is_not_refunded_again(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")
    backend.refunded["NS-20261101-0001"] = 499  # e.g. the first try went through but its answer was lost
    decided = service.decide(who("tok-admin"), request["id"], "approved", None)["request"]
    assert decided["status"] == "approved" and decided["refund"]["status"] == "already_refunded"
    assert backend.refunds == []
    assert "already been sent" in service.get(who("tok-asha"), chat["id"])["messages"][-1]["text"]


def test_a_cash_order_is_approved_for_a_refund_by_hand(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261103-0004")
    decided = service.decide(who("tok-admin"), request["id"], "approved", None)["request"]
    assert decided["status"] == "approved" and decided["refund"]["status"] == "by_hand"
    assert backend.refunds == []

    team_view = service.detail(who("tok-admin"), chat["id"])["messages"]
    assert team_view[-1]["role"] == "note" and "paid in cash" in team_view[-1]["text"]
    customer_view = service.get(who("tok-asha"), chat["id"])["messages"]
    assert "Our team will process the refund" in customer_view[-1]["text"]
    assert all("paid in cash" not in m["text"] for m in customer_view)  # the note is for the team only


def test_a_return_is_approved_first_and_refunded_when_the_team_says_so(service, who, resolver, backend):
    chat, request = raise_request(service, who, resolver, "return", "NS-20261101-0001")

    with pytest.raises(ServiceError) as err:  # not before it is approved
        service.refund_request(who("tok-admin"), request["id"])
    assert err.value.status == 409

    approved = service.decide(who("tok-support"), request["id"], "approved", "Pickup tomorrow.")["request"]
    assert approved["status"] == "approved" and approved["refund"] is None
    assert backend.refunds == []  # approving a return moves no money

    with pytest.raises(ServiceError) as err:  # support still cannot send money
        service.refund_request(who("tok-support"), request["id"])
    assert err.value.status == 403 and backend.refunds == []

    refunded = service.refund_request(who("tok-admin"), request["id"], 200)["request"]
    assert refunded["status"] == "approved" and refunded["refund"]["status"] == "sent" and refunded["refund"]["amount"] == 200
    assert backend.refunds[0]["amount"] == 200
    assert "refund of ₹200 for order NS-20261101-0001 has been sent" in service.get(who("tok-asha"), chat["id"])["messages"][-1]["text"]

    with pytest.raises(ServiceError) as err:  # once only
        service.refund_request(who("tok-admin"), request["id"])
    assert err.value.status == 409 and len(backend.refunds) == 1


def test_only_one_team_member_at_a_time_can_send_a_requests_money(service, who, resolver, backend, store):
    chat, request = raise_request(service, who, resolver, "refund", "NS-20261101-0001")
    assert store.claim_request(request["id"], service.now(), service.now())  # someone is mid-way through it

    with pytest.raises(ServiceError) as err:
        service.decide(who("tok-admin"), request["id"], "approved", None)
    assert err.value.status == 409 and backend.refunds == []

    for _ in range(130):  # the hold stops counting after two minutes (the test clock moves 1 s per call)
        service.now()
    assert service.decide(who("tok-admin"), request["id"], "approved", None)["request"]["refund"]["status"] == "sent"


def test_photo_goes_to_s3_and_to_the_team(service, who, s3):
    caller = who("tok-asha")
    chat = service.start(caller, "return", "NS-20261101-0001", None)["conversation"]
    sent = service.add_photo(caller, chat["id"], PNG)
    photo = sent["messages"][0]
    assert photo["role"] == "customer" and photo["photoUrl"].startswith("https://signed.example/chat-photos/")
    assert len(s3.objects) == 1
    assert sent["conversation"]["status"] == "waiting"


def test_photo_must_really_be_an_image(service, who):
    from src.photos import PhotoError

    caller = who("tok-asha")
    chat = service.start(caller, "return", None, None)["conversation"]
    with pytest.raises(PhotoError) as err:
        service.add_photo(caller, chat["id"], b"%PDF-1.7 not an image")
    assert err.value.status == 415


def test_feedback_yes_closes_no_reopens(service, who):
    caller = who("tok-asha")
    chat = service.start(caller, "other", None, None)["conversation"]
    no = service.feedback(caller, chat["id"], False)["conversation"]
    assert no["status"] == "waiting" and no["solved"] is False
    yes = service.feedback(caller, chat["id"], True)["conversation"]
    assert yes["status"] == "solved" and yes["solved"] is True
    with pytest.raises(ServiceError) as err:
        service.send(caller, chat["id"], "one more thing")
    assert err.value.status == 409


def test_new_messages_after_the_last_one_shown(service, who):
    caller = who("tok-asha")
    started = service.start(caller, "other", None, None)
    last_id = started["messages"][-1]["id"]
    assert service.new_messages(caller, started["conversation"]["id"], last_id)["messages"] == []
    service.reply(who("tok-support"), started["conversation"]["id"], "Hello from the team")
    fresh = service.new_messages(caller, started["conversation"]["id"], last_id)["messages"]
    assert [m["role"] for m in fresh] == ["system", "agent"]
    assert fresh[0]["text"] == "Neha from our team joined" and fresh[1]["agentName"] == "Neha"


def test_list_mine_needs_login(service, who):
    service.start(who("tok-asha"), "other", None, None)
    assert len(service.list_mine(who("tok-asha"))["conversations"]) == 1
    assert service.list_mine(who("tok-ravi"))["conversations"] == []
    with pytest.raises(ServiceError):
        service.list_mine(who())


# ── team ─────────────────────────────────────────────────────────────────────

def test_only_help_chat_roles_reach_the_inbox(service, who):
    with pytest.raises(AuthError) as err:
        service.inbox(who("tok-warehouse"), "open", "", 1, 25)
    assert err.value.status == 403
    with pytest.raises(AuthError) as err:
        service.inbox(who("tok-asha"), "open", "", 1, 25)
    assert err.value.status == 403
    with pytest.raises(AuthError) as err:
        service.inbox(who(), "open", "", 1, 25)
    assert err.value.status == 401
    assert service.inbox(who("tok-admin"), "open", "", 1, 25)["pagination"]["total"] == 0


def test_inbox_views_search_and_summary(service, who, resolver):
    asha, staff = who("tok-asha"), who("tok-support")
    chat = service.start(asha, "other", None, None)["conversation"]
    resolver.result = {"final_response": HANDOVER_MESSAGE, "escalated": True, "escalation_reason": "x"}
    service.send(asha, chat["id"], "person please")

    assert service.summary(staff) == {"waiting": 1}
    inbox = service.inbox(staff, "open", "", 1, 25)
    assert inbox["counts"] == {"open": 1, "mine": 0} and inbox["conversations"][0]["customer"]["name"] == "Asha Verma"
    assert service.inbox(staff, "open", "asha", 1, 25)["pagination"]["total"] == 1
    assert service.inbox(staff, "open", "ravi", 1, 25)["pagination"]["total"] == 0

    service.assign(staff, chat["id"])
    assert service.inbox(staff, "mine", "", 1, 25)["pagination"]["total"] == 1
    service.solve(staff, chat["id"])
    assert service.inbox(staff, "solved", "", 1, 25)["pagination"]["total"] == 1
    assert service.get(asha, chat["id"])["messages"][-1]["text"] == "Our team has closed this chat."


def test_reply_note_priority(service, who):
    asha, staff = who("tok-asha"), who("tok-support")
    chat = service.start(asha, "other", None, None)["conversation"]
    replied = service.reply(staff, chat["id"], "Hi Asha")
    assert replied["conversation"]["status"] == "agent"
    assert replied["conversation"]["assignedTo"] == {"id": "s-neha", "name": "Neha Singh"}
    note = service.note(staff, chat["id"], "Called the courier")["messages"]
    assert [m["role"] for m in note] == ["note"]
    assert "Called the courier" not in str(service.get(asha, chat["id"]))
    assert service.set_priority(staff, chat["id"], "high")["conversation"]["priority"] == "high"
    with pytest.raises(ServiceError):
        service.set_priority(staff, chat["id"], "urgent")


def test_expired_login_is_401(who):
    with pytest.raises(AuthError) as err:
        who("tok-expired")
    assert err.value.status == 401
