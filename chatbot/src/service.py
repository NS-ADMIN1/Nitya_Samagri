"""
The help chat's rules — everything the API endpoints do, without HTTP.

Chat status:
    bot      the assistant answers each customer message
    waiting  handed to the team (asked for a person, a request needs a
             decision, a photo arrived, or the assistant was unsure);
             the assistant stays quiet from here on
    agent    a team member has replied
    solved   closed by the team or confirmed by the customer

Requests (raised by the assistant, decided by the team):
    return   approving records the decision; no money moves yet. Once the
             item is back (or is not wanted back) the team sends the refund
             with refund_request().
    refund   approving SENDS the refund, through the backend's
             POST /payments/refund with the team member's own login — so
             only someone the backend allows to refund can approve one. If
             the refund does not go through, the request stays pending.

The JSON shapes returned here are the contract with the two frontends:
    customer side  apps/web/lib/chatApi.ts      (ChatConversation, ChatMessage)
    team side      apps/admin/lib/helpChats.ts  (AdminChat, AdminChatMessage, ChatRequest)
Change them together.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

from .auth import Caller, hash_token, new_guest_token, require_help_chat_staff
from .backend_client import BackendClient, BackendError, valid_order_id
from .config import Settings
from .graph import HANDOVER_MESSAGE
from .photos import PhotoStorage
from .state import ChatState, HistoryItem
from .store import Doc, Store, new_id, utcnow
from .tools import Toolbox

TOPICS = ("order", "return", "payment", "product", "other")
INBOX_VIEWS = ("open", "mine", "solved")
PRIORITIES = ("low", "medium", "high")
MAX_TEXT = 2000
MAX_NOTE = 500
IST = timezone(timedelta(hours=5, minutes=30))

# Backend payment statuses that mean money was received for the order.
PAID_STATUSES = ("paid", "partially_refunded")
# How long one team member holds a request while it is decided or refunded.
# A hold left behind by a crash stops counting after this long.
REQUEST_HOLD_SECONDS = 120
BANK_DELAY = "Your bank may take a few working days to show it."
CASH_ORDER_NOTE = (
    "This order was paid in cash, so no money was sent automatically. Refund the customer by UPI or "
    "bank transfer, then mark the order Refunded on the Orders page."
)

# Runs the agents for one message: (state, toolbox) -> final state.
Resolver = Callable[[ChatState, Toolbox], ChatState]

GREETINGS = {
    "order": "Namaste! Which order would you like to know about? Please share the order ID.",
    "return": "Namaste! Please tell me what went wrong with your order. If an item is damaged or wrong, you can add a photo.",
    "payment": "Namaste! Please tell me what happened with your payment or refund.",
    "product": "Namaste! What would you like to know about our products or pooja kits?",
    "other": "Namaste! How can we help you today?",
}
ORDER_GREETINGS = {
    "return": "Namaste! Please tell me what went wrong with order {order}. If an item is damaged or wrong, you can add a photo.",
    "payment": "Namaste! Please tell me what happened with the payment or refund for order {order}.",
    "product": "Namaste! What would you like to know about the items in order {order}?",
    "other": "Namaste! How can we help you with order {order}?",
}
# For "Track my order" with an order picked, the assistant answers this straight away.
TRACK_QUESTION = "Where is my order {order} and when will it arrive?"


class ServiceError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def iso(value: Any) -> Optional[str]:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def clean_text(text: Any, limit: int = MAX_TEXT) -> str:
    value = str(text or "").strip()
    if not value:
        raise ServiceError(400, "Please type a message.")
    if len(value) > limit:
        raise ServiceError(400, f"Please keep messages under {limit} characters.")
    return value


def clean_amount(value: Any) -> Optional[float]:
    """A refund amount in rupees, or None for "everything that is left"."""
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value < 10_000_000:
        raise ServiceError(400, "Enter a refund amount above 0, or leave it empty to refund everything.")
    return round(float(value), 2)


def rupees(amount: Any) -> str:
    try:
        value = float(amount)
    except (TypeError, ValueError):
        return "the amount paid"
    return f"₹{value:,.0f}" if value == int(value) else f"₹{value:,.2f}"


def _refund_failed(exc: BackendError) -> ServiceError:
    """What to tell the team member when the backend did not send a refund."""
    if exc.status == 401:
        return ServiceError(401, "Your login has expired. Please log in again.")
    if exc.status == 403:
        return ServiceError(403, "Your account is not allowed to send refunds. Ask an admin to approve this request.")
    if exc.status == 404:
        return ServiceError(404, "This order could not be found.")
    # 502 is the backend saying the payment gateway (or the warehouse) refused:
    # a definite "no", with the reason. Any other 5xx, or no answer at all,
    # leaves it unknown whether money moved.
    if exc.status == 0 or (exc.status >= 500 and exc.status != 502):
        return ServiceError(
            503,
            "The order system did not answer, so it is not certain whether the refund was sent. "
            "Open the order to check before trying again.",
        )
    reason = exc.message.removeprefix("Refund failed: ")
    return ServiceError(409, f"The refund was not sent: {reason}")


class ChatService:
    def __init__(
        self,
        store: Store,
        backend: BackendClient,
        photos: PhotoStorage,
        settings: Settings,
        resolver: Resolver,
        now: Callable[[], datetime] = utcnow,
    ) -> None:
        self.store = store
        self.backend = backend
        self.photos = photos
        self.settings = settings
        self.resolver = resolver
        self.now = now

    # ── views (the JSON the frontends read) ───────────────────────────────
    def customer_conversation_view(self, c: Doc) -> dict[str, Any]:
        assigned = c.get("assigned_to") or {}
        view: dict[str, Any] = {
            "id": c["_id"],
            "ref": c["ref"],
            "topic": c["topic"],
            "status": c["status"],
            "solved": c.get("solved"),
            "lastMessage": c.get("last_message") or "",
            "createdAt": iso(c.get("created_at")),
            "updatedAt": iso(c.get("updated_at")),
        }
        if c.get("order_id"):
            view["orderId"] = c["order_id"]
        if assigned.get("name"):
            view["agentName"] = assigned["name"].split(" ")[0]
        return view

    def message_view(self, m: Doc) -> dict[str, Any]:
        view: dict[str, Any] = {
            "id": m["_id"],
            "role": m["role"],
            "text": m.get("text") or "",
            "createdAt": iso(m.get("created_at")),
        }
        if m.get("agent_name"):
            view["agentName"] = m["agent_name"]
        url = self.photos.url(m.get("photo_key"))
        if url:
            view["photoUrl"] = url
        return view

    def admin_chat_view(self, c: Doc) -> dict[str, Any]:
        customer = c.get("customer") or {}
        assigned = c.get("assigned_to")
        return {
            "id": c["_id"],
            "ref": c["ref"],
            "topic": c["topic"],
            "status": c["status"],
            "priority": c.get("priority") or "medium",
            "orderId": c.get("order_id") or None,
            "customer": {
                "id": customer.get("id") or None,
                "name": customer.get("name") or None,
                "phone": customer.get("phone") or None,
                "email": customer.get("email") or None,
                "guest": bool(customer.get("guest")),
            },
            "assignedTo": {"id": assigned["id"], "name": assigned["name"]} if assigned else None,
            "lastMessage": c.get("last_message") or "",
            "lastMessageAt": iso(c.get("last_message_at")),
            "solved": c.get("solved"),
            "createdAt": iso(c.get("created_at")),
            "updatedAt": iso(c.get("updated_at")),
        }

    @staticmethod
    def request_view(r: Doc) -> dict[str, Any]:
        # refund.status:  "sent"              the money was sent back through the payment gateway
        #                 "already_refunded"  the order had been refunded before; nothing was sent again
        #                 "by_hand"           paid in cash — the team refunds by UPI / bank transfer
        refund = None
        if r.get("refund_status"):
            refund = {
                "status": r["refund_status"],
                "amount": r.get("refund_amount"),
                "by": r.get("refunded_by"),
                "at": iso(r.get("refunded_at")),
            }
        return {
            "id": r["_id"],
            "type": r["type"],
            "orderId": r["order_id"],
            "reason": r.get("reason") or "",
            "status": r["status"],
            "decidedBy": r.get("decided_by"),
            "decisionNote": r.get("decision_note"),
            "createdAt": iso(r.get("created_at")),
            "decidedAt": iso(r.get("decided_at")),
            "refund": refund,
        }

    # ── helpers ───────────────────────────────────────────────────────────
    def _new_ref(self) -> str:
        day = self.now().astimezone(IST).strftime("%Y%m%d")
        return f"ST-{day}-{self.store.next_counter(f'ref:{day}'):04d}"

    def _add_message(self, conversation_id: str, role: str, text: str, **extra: Any) -> Doc:
        counted = self.store.update_conversation(conversation_id, {}, inc={"msg_seq": 1})
        if counted is None:
            raise ServiceError(404, "Chat not found.")
        now = self.now()
        doc: Doc = {
            "_id": new_id(),
            "conversation_id": conversation_id,
            "seq": counted["msg_seq"],
            "role": role,
            "text": text,
            "created_at": now,
            **extra,
        }
        self.store.insert_message(doc)
        fields: Doc = {"updated_at": now}
        if role != "note":  # notes are for the team; the list shows the conversation itself
            fields["last_message"] = (text or ("Sent a photo" if extra.get("photo_key") else ""))[:200]
            fields["last_message_at"] = now
        self.store.update_conversation(conversation_id, fields)
        return doc

    def _owned(self, caller: Caller, conversation_id: str) -> Doc:
        conversation = self.store.get_conversation(conversation_id)
        key = caller.owner_key()
        if not conversation or not key or conversation.get("owner_key") != key:
            raise ServiceError(404, "Chat not found.")
        return conversation

    def _staff_conversation(self, conversation_id: str) -> Doc:
        conversation = self.store.get_conversation(conversation_id)
        if not conversation:
            raise ServiceError(404, "Chat not found.")
        return conversation

    def _history(self, conversation_id: str, before_seq: int) -> list[HistoryItem]:
        roles = {"customer": "customer", "bot": "assistant", "agent": "team"}
        history: list[HistoryItem] = []
        for m in self.store.list_messages(conversation_id, include_notes=False):
            if m["seq"] >= before_seq or m["role"] not in roles:
                continue
            text = m.get("text") or ("[sent a photo]" if m.get("photo_key") else "")
            if text:
                history.append({"role": roles[m["role"]], "text": text})
        return history

    def _hand_over(self, conversation: Doc, reason: str, high_priority: bool = False) -> None:
        fields: Doc = {"status": "waiting"}
        if high_priority:
            fields["priority"] = "high"
        self.store.update_conversation(conversation["_id"], fields)
        self._add_message(conversation["_id"], "note", f"Handed to the team: {reason}"[:MAX_NOTE], agent_name="Assistant")

    def _bot_reply(self, conversation: Doc, caller: Caller, question: str, question_seq: int) -> None:
        """Runs the agents on `question` and stores the assistant's reply (and any handover)."""
        if conversation.get("bot_turns", 0) >= self.settings.max_bot_turns:
            self._add_message(conversation["_id"], "bot", HANDOVER_MESSAGE)
            self._hand_over(conversation, "The chat reached the assistant's reply limit.")
            return

        toolbox = Toolbox(self.backend, self.store, caller, conversation, now=self.now)
        state: ChatState = {
            "question": question,
            "history": self._history(conversation["_id"], question_seq),
            "topic": conversation.get("topic") or "other",
            "order_id": conversation.get("order_id") or "",
            "logged_in": caller.logged_in,
            "customer_name": caller.name,
        }
        try:
            result = self.resolver(state, toolbox)
        except Exception as exc:  # AI provider down, no key, unexpected reply …
            result = {"final_response": HANDOVER_MESSAGE, "escalated": True, "escalation_reason": f"The assistant was unavailable ({type(exc).__name__})."}

        reply = (result.get("final_response") or "").strip() or HANDOVER_MESSAGE
        self._add_message(conversation["_id"], "bot", reply, trace=list(result.get("trace") or [])[-30:])
        self.store.update_conversation(conversation["_id"], {}, inc={"bot_turns": 1})

        urgent = result.get("urgency") == "high"
        if result.get("escalated"):
            self._hand_over(conversation, str(result.get("escalation_reason") or "The assistant asked for a person."), urgent)
        elif toolbox.requests_raised:
            raised = ", ".join(f"{r['type']} for {r['order_id']}" for r in toolbox.requests_raised)
            self._hand_over(conversation, f"The assistant raised a request ({raised}) — approve or reject it.", urgent)
        elif urgent:
            self.store.update_conversation(conversation["_id"], {"priority": "high"})

    def _verify_order(self, caller: Caller, order_id: str) -> None:
        if not valid_order_id(order_id):
            raise ServiceError(404, "We couldn't find that order on your account.")
        try:
            self.backend.order(caller.token, order_id)
        except BackendError as exc:
            if exc.status in (401, 403):
                raise ServiceError(401, "Your login has expired. Please log in again.") from exc
            if exc.status == 404:
                raise ServiceError(404, "We couldn't find that order on your account.") from exc
            raise ServiceError(503, "We couldn't check your order just now. Please try again.") from exc

    def _thread(self, conversation_id: str, after_seq: int = 0) -> dict[str, Any]:
        conversation = self.store.get_conversation(conversation_id)
        if not conversation:
            raise ServiceError(404, "Chat not found.")
        messages = self.store.list_messages(conversation_id, include_notes=False, after_seq=after_seq)
        return {
            "conversation": self.customer_conversation_view(conversation),
            "messages": [self.message_view(m) for m in messages],
        }

    # ── customer ──────────────────────────────────────────────────────────
    def start(self, caller: Caller, topic: str, order_id: Optional[str], text: Optional[str]) -> dict[str, Any]:
        if topic not in TOPICS:
            raise ServiceError(400, "Please pick a topic.")
        order_id = (order_id or "").strip() or None
        first_text = clean_text(text) if text and str(text).strip() else None

        # A visitor who is not logged in gets a guest token on their first chat;
        # later chats from the same browser reuse it (sent as X-Chat-Guest).
        guest_token: Optional[str] = None
        actor = caller
        if not caller.logged_in and not caller.guest_hash:
            guest_token = new_guest_token()
            actor = Caller(kind="guest", guest_hash=hash_token(guest_token))
        elif not caller.logged_in:
            actor = Caller(kind="guest", guest_hash=caller.guest_hash)

        if order_id:
            if not caller.logged_in:
                raise ServiceError(400, "Please log in to ask about a specific order.")
            self._verify_order(caller, order_id)

        now = self.now()
        conversation: Doc = {
            "_id": new_id(),
            "ref": self._new_ref(),
            "topic": topic,
            "status": "bot",
            "priority": "medium",
            "order_id": order_id,
            "owner_key": actor.owner_key(),
            "customer": {
                "id": caller.user_id or None,
                "name": caller.name or None,
                "phone": caller.phone or None,
                "email": caller.email or None,
                "guest": not caller.logged_in,
            },
            "assigned_to": None,
            "solved": None,
            "bot_turns": 0,
            "msg_seq": 0,
            "last_message": "",
            "last_message_at": now,
            "created_at": now,
            "updated_at": now,
        }
        self.store.insert_conversation(conversation)

        if first_text:
            message = self._add_message(conversation["_id"], "customer", first_text)
            self._bot_reply(self.store.get_conversation(conversation["_id"]) or conversation, actor, first_text, message["seq"])
        elif topic == "order" and order_id:
            question = TRACK_QUESTION.format(order=order_id)
            self._bot_reply(conversation, actor, question, question_seq=1)
        else:
            greeting = ORDER_GREETINGS.get(topic, GREETINGS[topic]) if order_id else GREETINGS[topic]
            self._add_message(conversation["_id"], "bot", greeting.format(order=order_id or ""))

        result = self._thread(conversation["_id"])
        if guest_token:
            result["guestToken"] = guest_token
        return result

    def get(self, caller: Caller, conversation_id: str) -> dict[str, Any]:
        self._owned(caller, conversation_id)
        return self._thread(conversation_id)

    def new_messages(self, caller: Caller, conversation_id: str, after_id: Optional[str]) -> dict[str, Any]:
        self._owned(caller, conversation_id)
        after_seq = 0
        if after_id:
            message = self.store.get_message(after_id)
            if message and message["conversation_id"] == conversation_id:
                after_seq = message["seq"]
        return self._thread(conversation_id, after_seq)

    def send(self, caller: Caller, conversation_id: str, text: Any) -> dict[str, Any]:
        conversation = self._owned(caller, conversation_id)
        if conversation["status"] == "solved":
            raise ServiceError(409, "This chat is closed. Please start a new one.")
        value = clean_text(text)
        message = self._add_message(conversation_id, "customer", value)
        if conversation["status"] == "bot":
            self._bot_reply(self.store.get_conversation(conversation_id) or conversation, caller, value, message["seq"])
        return self._thread(conversation_id, after_seq=message["seq"] - 1)

    def add_photo(self, caller: Caller, conversation_id: str, data: bytes) -> dict[str, Any]:
        conversation = self._owned(caller, conversation_id)
        if conversation["status"] == "solved":
            raise ServiceError(409, "This chat is closed. Please start a new one.")
        key = self.photos.save(conversation_id, data)
        message = self._add_message(conversation_id, "customer", "", photo_key=key)
        if conversation["status"] == "bot":
            # The assistant cannot look at photos; a person checks them.
            self._add_message(conversation_id, "bot", "Thank you for the photo. I am passing it to our team, and they will reply here in this chat.")
            self._hand_over(conversation, "The customer sent a photo.")
        return self._thread(conversation_id, after_seq=message["seq"] - 1)

    def feedback(self, caller: Caller, conversation_id: str, solved: Any) -> dict[str, Any]:
        if not isinstance(solved, bool):
            raise ServiceError(400, "Please answer yes or no.")
        conversation = self._owned(caller, conversation_id)
        if solved:
            updated = self.store.update_conversation(conversation_id, {"status": "solved", "solved": True, "updated_at": self.now()})
        else:
            updated = self.store.update_conversation(conversation_id, {"status": "waiting", "solved": False, "updated_at": self.now()})
            self._add_message(conversation_id, "system", "You said the problem is not solved yet. Our team will reply here.")
            updated = self.store.get_conversation(conversation_id)
        return {"conversation": self.customer_conversation_view(updated or conversation)}

    def list_mine(self, caller: Caller) -> dict[str, Any]:
        if not caller.logged_in:
            raise ServiceError(401, "Please log in to see your chats.")
        docs = self.store.list_customer_conversations(caller.user_id, limit=50)
        return {"conversations": [self.customer_conversation_view(c) for c in docs]}

    # ── team (admin panel) ────────────────────────────────────────────────
    def inbox(self, caller: Caller, view: str, q: str, page: int, limit: int) -> dict[str, Any]:
        require_help_chat_staff(caller)
        if view not in INBOX_VIEWS:
            raise ServiceError(400, "Unknown view.")
        page = max(1, page)
        limit = max(1, min(limit, 50))
        docs, total = self.store.list_inbox(view, caller.user_id, q or "", (page - 1) * limit, limit)
        return {
            "conversations": [self.admin_chat_view(c) for c in docs],
            "counts": {"open": self.store.count_inbox("open", caller.user_id), "mine": self.store.count_inbox("mine", caller.user_id)},
            "pagination": {"page": page, "limit": limit, "total": total},
        }

    def detail(self, caller: Caller, conversation_id: str) -> dict[str, Any]:
        require_help_chat_staff(caller)
        conversation = self._staff_conversation(conversation_id)
        messages = self.store.list_messages(conversation_id, include_notes=True)
        return {
            "conversation": self.admin_chat_view(conversation),
            "messages": [self.message_view(m) for m in messages],
            "requests": [self.request_view(r) for r in self.store.list_requests(conversation_id)],
        }

    def _join(self, caller: Caller, conversation: Doc) -> None:
        if not conversation.get("assigned_to"):
            self.store.update_conversation(conversation["_id"], {"assigned_to": {"id": caller.user_id, "name": caller.name or "Team"}})
            self._add_message(conversation["_id"], "system", f"{caller.first_name} from our team joined")

    def reply(self, caller: Caller, conversation_id: str, text: Any) -> dict[str, Any]:
        require_help_chat_staff(caller)
        conversation = self._staff_conversation(conversation_id)
        if conversation["status"] == "solved":
            raise ServiceError(409, "This chat is solved. The customer can start a new one.")
        value = clean_text(text)
        before = conversation.get("msg_seq", 0)
        self._join(caller, conversation)
        self.store.update_conversation(conversation_id, {"status": "agent"})
        self._add_message(conversation_id, "agent", value, agent_name=caller.first_name, staff_id=caller.user_id)
        return self._admin_thread(conversation_id, before)

    def note(self, caller: Caller, conversation_id: str, text: Any) -> dict[str, Any]:
        require_help_chat_staff(caller)
        self._staff_conversation(conversation_id)
        value = clean_text(text)
        message = self._add_message(conversation_id, "note", value, agent_name=caller.name or "Team", staff_id=caller.user_id)
        return self._admin_thread(conversation_id, message["seq"] - 1)

    def _admin_thread(self, conversation_id: str, after_seq: int) -> dict[str, Any]:
        conversation = self._staff_conversation(conversation_id)
        messages = self.store.list_messages(conversation_id, include_notes=True, after_seq=after_seq)
        return {"conversation": self.admin_chat_view(conversation), "messages": [self.message_view(m) for m in messages]}

    def assign(self, caller: Caller, conversation_id: str) -> dict[str, Any]:
        require_help_chat_staff(caller)
        conversation = self._staff_conversation(conversation_id)
        fields: Doc = {"assigned_to": {"id": caller.user_id, "name": caller.name or "Team"}, "updated_at": self.now()}
        if conversation["status"] == "bot":
            fields["status"] = "waiting"  # a person has taken it; the assistant stops answering
        updated = self.store.update_conversation(conversation_id, fields)
        return {"conversation": self.admin_chat_view(updated or conversation)}

    def solve(self, caller: Caller, conversation_id: str) -> dict[str, Any]:
        require_help_chat_staff(caller)
        conversation = self._staff_conversation(conversation_id)
        if conversation["status"] != "solved":
            self.store.update_conversation(conversation_id, {"status": "solved", "solved": None, "updated_at": self.now()})
            self._add_message(conversation_id, "system", "Our team has closed this chat.")
        return {"conversation": self.admin_chat_view(self._staff_conversation(conversation_id))}

    def set_priority(self, caller: Caller, conversation_id: str, priority: Any) -> dict[str, Any]:
        require_help_chat_staff(caller)
        if priority not in PRIORITIES:
            raise ServiceError(400, "Priority must be low, medium or high.")
        self._staff_conversation(conversation_id)
        updated = self.store.update_conversation(conversation_id, {"priority": priority})
        return {"conversation": self.admin_chat_view(updated)}  # type: ignore[arg-type]

    # ── requests: decisions and refunds ───────────────────────────────────
    def _hold_request(self, request_id: str) -> Doc:
        """One team member at a time may decide or refund a request (the service runs as several processes)."""
        now = self.now()
        held = self.store.claim_request(request_id, now, now - timedelta(seconds=REQUEST_HOLD_SECONDS))
        if not held:
            raise ServiceError(409, "Someone else is working on this request right now. Please check again in a moment.")
        return held

    def _release_request(self, request_id: str) -> None:
        self.store.update_request(request_id, {"money_lock_at": None})

    def _send_refund(self, caller: Caller, request: Doc, amount: Optional[float]) -> Doc:
        """
        Send a request's refund through the backend, with this team member's
        own login, and return what to record on the request (refund_status and
        friends — see request_view). Raises ServiceError when no refund was
        sent; the request must then be left as it was.
        """
        order_id = request["order_id"]
        done: Doc = {"refunded_by": caller.name or "Team", "refunded_at": self.now()}
        try:
            order = self.backend.order(caller.token, order_id)
            payment = order.get("paymentStatus")

            if payment == "refunded":
                # Refunded some other way, or by an earlier try whose answer was lost.
                return {**done, "refund_status": "already_refunded", "refund_amount": order.get("refundAmount") or order.get("total")}
            if payment not in PAID_STATUSES:
                raise ServiceError(409, "Nothing has been paid on this order, so there is nothing to refund.")
            if not order.get("razorpayPaymentId"):
                return {**done, "refund_status": "by_hand", "refund_amount": None}

            conversation = self.store.get_conversation(request["conversation_id"]) or {}
            reason = f"Approved in help chat {conversation.get('ref') or ''} by {caller.name or 'the team'}".replace("  ", " ")
            sent = self.backend.refund(caller.token, order_id, amount, reason)
        except BackendError as exc:
            raise _refund_failed(exc) from exc

        return {**done, "refund_status": "sent", "refund_amount": sent.get("amount"), "refund_id": sent.get("refundId")}

    @staticmethod
    def _refund_line(outcome: Doc, order_id: str = "") -> str:
        """What the customer is told about the money."""
        about = f" for order {order_id}" if order_id else ""
        if outcome.get("refund_status") == "sent":
            return f"A refund of {rupees(outcome.get('refund_amount'))}{about} has been sent to your original payment method. {BANK_DELAY}"
        if outcome.get("refund_status") == "already_refunded":
            return f"The refund{about or ' for this order'} has already been sent to your original payment method. {BANK_DELAY}"
        return f"Our team will process the refund{about} and update you here."

    def _tell_customer(self, caller: Caller, request: Doc, text: str, cash_order: bool) -> None:
        conversation = self.store.get_conversation(request["conversation_id"])
        if not conversation or conversation["status"] == "solved":
            return
        self._join(caller, conversation)
        self.store.update_conversation(conversation["_id"], {"status": "agent"})
        self._add_message(conversation["_id"], "agent", text, agent_name=caller.first_name, staff_id=caller.user_id)
        if cash_order:
            self._add_message(conversation["_id"], "note", CASH_ORDER_NOTE, agent_name="Assistant")

    def decide(self, caller: Caller, request_id: str, decision: Any, note: Any, refund_amount: Any = None) -> dict[str, Any]:
        require_help_chat_staff(caller)
        if decision not in ("approved", "rejected"):
            raise ServiceError(400, "Decision must be approved or rejected.")
        amount = clean_amount(refund_amount)
        request = self.store.get_request(request_id)
        if not request:
            raise ServiceError(404, "Request not found.")
        if request["status"] != "pending":
            raise ServiceError(409, "This request has already been decided.")
        note_text = str(note or "").strip()[:MAX_NOTE] or None

        outcome: Doc = {}
        request = self._hold_request(request_id)
        try:
            if request["status"] != "pending":
                raise ServiceError(409, "This request has already been decided.")
            # Approving a refund request sends the money. If that fails, this
            # raises and the request stays pending — never "approved" with no refund.
            if decision == "approved" and request["type"] == "refund":
                outcome = self._send_refund(caller, request, amount)
        except Exception:
            self._release_request(request_id)
            raise

        updated = self.store.update_request(
            request_id,
            {
                "status": decision,
                "decided_by": caller.name or "Team",
                "decision_note": note_text,
                "decided_at": self.now(),
                "money_lock_at": None,
                **outcome,
            },
        )

        what = "refund" if request["type"] == "refund" else "return / replacement"
        if decision == "approved":
            text = f"Your {what} request for order {request['order_id']} has been approved. " + (
                self._refund_line(outcome) if request["type"] == "refund" else "Our team will share the next steps here."
            )
        else:
            text = f"We are sorry, we could not approve your {what} request for order {request['order_id']}."
        if note_text:
            text += f" {note_text}"
        self._tell_customer(caller, request, text, cash_order=outcome.get("refund_status") == "by_hand")

        return {"request": self.request_view(updated or request)}

    def refund_request(self, caller: Caller, request_id: str, refund_amount: Any = None) -> dict[str, Any]:
        """
        Send the refund for a request that is already approved — a return
        whose item is back (or is not wanted back), or a refund request that
        was approved before approving sent money.
        """
        require_help_chat_staff(caller)
        amount = clean_amount(refund_amount)
        if not self.store.get_request(request_id):
            raise ServiceError(404, "Request not found.")

        request = self._hold_request(request_id)
        try:
            if request["status"] != "approved":
                raise ServiceError(409, "Only an approved request can be refunded.")
            if request.get("refund_status") in ("sent", "already_refunded"):
                raise ServiceError(409, "The refund for this request has already been sent.")
            outcome = self._send_refund(caller, request, amount)
        except Exception:
            self._release_request(request_id)
            raise

        updated = self.store.update_request(request_id, {"money_lock_at": None, **outcome})
        self._tell_customer(
            caller,
            request,
            self._refund_line(outcome, request["order_id"]),
            cash_order=outcome["refund_status"] == "by_hand",
        )

        return {"request": self.request_view(updated or request)}

    def summary(self, caller: Caller) -> dict[str, Any]:
        require_help_chat_staff(caller)
        return {"waiting": self.store.count_status("waiting")}
