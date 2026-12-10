"""
Where chats are kept.

Four MongoDB collections, all owned by this service (the backend never
touches them):

    chat_conversations   one document per chat
    chat_messages        one document per message (customer, assistant, team, note)
    chat_requests        return / refund requests the assistant raised for the team
                         (claim_request() lets only one team member at a time
                         send money for a request)
    chat_counters        running numbers for the ST-YYYYMMDD-NNNN chat references

`MongoStore` is the real one. `MemoryStore` keeps everything in Python
lists for the tests. Both offer exactly the same methods, so the rest of the
service never knows which one it has.

Documents use string ids (uuid4 hex), not ObjectIds, so they move between
the two stores — and into JSON — unchanged.
"""

from __future__ import annotations

import copy
import re
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Optional, Protocol

Doc = dict[str, Any]

# Which chats each inbox tab shows (admin "Help chats").
OPEN_STATUSES = ("waiting", "agent")


def new_id() -> str:
    return uuid.uuid4().hex


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Store(Protocol):
    def next_counter(self, key: str) -> int: ...

    def insert_conversation(self, doc: Doc) -> Doc: ...
    def get_conversation(self, conversation_id: str) -> Optional[Doc]: ...
    def update_conversation(self, conversation_id: str, fields: Doc, inc: Optional[dict[str, int]] = None) -> Optional[Doc]: ...
    def list_customer_conversations(self, user_id: str, limit: int) -> list[Doc]: ...
    def list_inbox(self, view: str, staff_id: str, q: str, skip: int, limit: int) -> tuple[list[Doc], int]: ...
    def count_inbox(self, view: str, staff_id: str) -> int: ...
    def count_status(self, status: str) -> int: ...

    def insert_message(self, doc: Doc) -> Doc: ...
    def list_messages(self, conversation_id: str, include_notes: bool, after_seq: int = 0) -> list[Doc]: ...
    def get_message(self, message_id: str) -> Optional[Doc]: ...

    def insert_request(self, doc: Doc) -> Doc: ...
    def get_request(self, request_id: str) -> Optional[Doc]: ...
    def update_request(self, request_id: str, fields: Doc) -> Optional[Doc]: ...
    def claim_request(self, request_id: str, now: datetime, stale_before: datetime) -> Optional[Doc]: ...
    def list_requests(self, conversation_id: str) -> list[Doc]: ...
    def find_pending_request(self, user_key: str, order_id: str, kind: str) -> Optional[Doc]: ...

    def ping(self) -> bool: ...


def _search_regex(q: str) -> "re.Pattern[str]":
    return re.compile(re.escape(q.strip()), re.IGNORECASE)


def _matches_view(doc: Doc, view: str, staff_id: str) -> bool:
    status = doc.get("status")
    if view == "open":
        return status in OPEN_STATUSES
    if view == "mine":
        return status != "solved" and (doc.get("assigned_to") or {}).get("id") == staff_id
    if view == "solved":
        return status == "solved"
    return False


def _matches_search(doc: Doc, pattern: "re.Pattern[str]") -> bool:
    customer = doc.get("customer") or {}
    fields = [doc.get("ref"), doc.get("order_id"), customer.get("name"), customer.get("phone"), customer.get("email")]
    return any(pattern.search(str(v)) for v in fields if v)


class MemoryStore:
    """In-memory store with the same behaviour as MongoStore. Used by tests."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.conversations: list[Doc] = []
        self.messages: list[Doc] = []
        self.requests: list[Doc] = []
        self.counters: dict[str, int] = {}

    def next_counter(self, key: str) -> int:
        with self._lock:
            self.counters[key] = self.counters.get(key, 0) + 1
            return self.counters[key]

    # ── conversations ─────────────────────────────────────────────────────
    def insert_conversation(self, doc: Doc) -> Doc:
        with self._lock:
            self.conversations.append(copy.deepcopy(doc))
        return doc

    def _find_conv(self, conversation_id: str) -> Optional[Doc]:
        return next((c for c in self.conversations if c["_id"] == conversation_id), None)

    def get_conversation(self, conversation_id: str) -> Optional[Doc]:
        doc = self._find_conv(conversation_id)
        return copy.deepcopy(doc) if doc else None

    def update_conversation(self, conversation_id: str, fields: Doc, inc: Optional[dict[str, int]] = None) -> Optional[Doc]:
        with self._lock:
            doc = self._find_conv(conversation_id)
            if not doc:
                return None
            doc.update(copy.deepcopy(fields))
            for key, amount in (inc or {}).items():
                doc[key] = doc.get(key, 0) + amount
            return copy.deepcopy(doc)

    def list_customer_conversations(self, user_id: str, limit: int) -> list[Doc]:
        docs = [c for c in self.conversations if (c.get("customer") or {}).get("id") == user_id]
        docs.sort(key=lambda c: c["updated_at"], reverse=True)
        return copy.deepcopy(docs[:limit])

    def list_inbox(self, view: str, staff_id: str, q: str, skip: int, limit: int) -> tuple[list[Doc], int]:
        docs = [c for c in self.conversations if _matches_view(c, view, staff_id)]
        if q.strip():
            pattern = _search_regex(q)
            docs = [c for c in docs if _matches_search(c, pattern)]
        docs.sort(key=lambda c: c.get("last_message_at") or c["updated_at"], reverse=True)
        return copy.deepcopy(docs[skip : skip + limit]), len(docs)

    def count_inbox(self, view: str, staff_id: str) -> int:
        return sum(1 for c in self.conversations if _matches_view(c, view, staff_id))

    def count_status(self, status: str) -> int:
        return sum(1 for c in self.conversations if c.get("status") == status)

    # ── messages ──────────────────────────────────────────────────────────
    def insert_message(self, doc: Doc) -> Doc:
        with self._lock:
            self.messages.append(copy.deepcopy(doc))
        return doc

    def list_messages(self, conversation_id: str, include_notes: bool, after_seq: int = 0) -> list[Doc]:
        docs = [
            m
            for m in self.messages
            if m["conversation_id"] == conversation_id
            and m["seq"] > after_seq
            and (include_notes or m["role"] != "note")
        ]
        docs.sort(key=lambda m: m["seq"])
        return copy.deepcopy(docs)

    def get_message(self, message_id: str) -> Optional[Doc]:
        doc = next((m for m in self.messages if m["_id"] == message_id), None)
        return copy.deepcopy(doc) if doc else None

    # ── requests ──────────────────────────────────────────────────────────
    def insert_request(self, doc: Doc) -> Doc:
        with self._lock:
            self.requests.append(copy.deepcopy(doc))
        return doc

    def get_request(self, request_id: str) -> Optional[Doc]:
        doc = next((r for r in self.requests if r["_id"] == request_id), None)
        return copy.deepcopy(doc) if doc else None

    def update_request(self, request_id: str, fields: Doc) -> Optional[Doc]:
        with self._lock:
            doc = next((r for r in self.requests if r["_id"] == request_id), None)
            if not doc:
                return None
            doc.update(copy.deepcopy(fields))
            return copy.deepcopy(doc)

    def claim_request(self, request_id: str, now: datetime, stale_before: datetime) -> Optional[Doc]:
        with self._lock:
            doc = next((r for r in self.requests if r["_id"] == request_id), None)
            held = doc.get("money_lock_at") if doc else None
            if not doc or (held is not None and held >= stale_before):
                return None
            doc["money_lock_at"] = now
            return copy.deepcopy(doc)

    def list_requests(self, conversation_id: str) -> list[Doc]:
        docs = [r for r in self.requests if r["conversation_id"] == conversation_id]
        docs.sort(key=lambda r: r["created_at"])
        return copy.deepcopy(docs)

    def find_pending_request(self, user_key: str, order_id: str, kind: str) -> Optional[Doc]:
        doc = next(
            (
                r
                for r in self.requests
                if r["user_key"] == user_key and r["order_id"] == order_id and r["type"] == kind and r["status"] == "pending"
            ),
            None,
        )
        return copy.deepcopy(doc) if doc else None

    def ping(self) -> bool:
        return True


class MongoStore:
    """The real store, on the backend's MongoDB (its own chat_* collections)."""

    def __init__(self, uri: str, default_db: str) -> None:
        from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument

        self._return_after = ReturnDocument.AFTER
        self._client = MongoClient(uri, serverSelectionTimeoutMS=5000, tz_aware=True)
        try:
            db = self._client.get_default_database()
        except Exception:  # URI without a database name
            db = self._client[default_db]
        self._db = db
        self.conversations = db["chat_conversations"]
        self.messages = db["chat_messages"]
        self.requests = db["chat_requests"]
        self.counters = db["chat_counters"]

        self.conversations.create_index([("status", ASCENDING), ("last_message_at", DESCENDING)])
        self.conversations.create_index([("customer.id", ASCENDING), ("updated_at", DESCENDING)])
        self.conversations.create_index([("assigned_to.id", ASCENDING), ("status", ASCENDING)])
        self.conversations.create_index("ref", unique=True)
        self.messages.create_index([("conversation_id", ASCENDING), ("seq", ASCENDING)], unique=True)
        self.requests.create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING)])
        self.requests.create_index([("user_key", ASCENDING), ("order_id", ASCENDING), ("type", ASCENDING), ("status", ASCENDING)])

    def next_counter(self, key: str) -> int:
        doc = self.counters.find_one_and_update(
            {"_id": key}, {"$inc": {"seq": 1}}, upsert=True, return_document=self._return_after
        )
        return int(doc["seq"])

    # ── conversations ─────────────────────────────────────────────────────
    def insert_conversation(self, doc: Doc) -> Doc:
        self.conversations.insert_one(dict(doc))
        return doc

    def get_conversation(self, conversation_id: str) -> Optional[Doc]:
        return self.conversations.find_one({"_id": conversation_id})

    def update_conversation(self, conversation_id: str, fields: Doc, inc: Optional[dict[str, int]] = None) -> Optional[Doc]:
        update: Doc = {}
        if fields:
            update["$set"] = fields
        if inc:
            update["$inc"] = inc
        if not update:
            return self.get_conversation(conversation_id)
        return self.conversations.find_one_and_update(
            {"_id": conversation_id}, update, return_document=self._return_after
        )

    def list_customer_conversations(self, user_id: str, limit: int) -> list[Doc]:
        return list(self.conversations.find({"customer.id": user_id}).sort("updated_at", -1).limit(limit))

    @staticmethod
    def _view_filter(view: str, staff_id: str) -> Doc:
        if view == "open":
            return {"status": {"$in": list(OPEN_STATUSES)}}
        if view == "mine":
            return {"status": {"$ne": "solved"}, "assigned_to.id": staff_id}
        if view == "solved":
            return {"status": "solved"}
        return {"_id": None}

    def list_inbox(self, view: str, staff_id: str, q: str, skip: int, limit: int) -> tuple[list[Doc], int]:
        query = self._view_filter(view, staff_id)
        if q.strip():
            pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
            query = {
                **query,
                "$or": [
                    {"ref": pattern},
                    {"order_id": pattern},
                    {"customer.name": pattern},
                    {"customer.phone": pattern},
                    {"customer.email": pattern},
                ],
            }
        total = self.conversations.count_documents(query)
        docs = list(self.conversations.find(query).sort("last_message_at", -1).skip(skip).limit(limit))
        return docs, total

    def count_inbox(self, view: str, staff_id: str) -> int:
        return self.conversations.count_documents(self._view_filter(view, staff_id))

    def count_status(self, status: str) -> int:
        return self.conversations.count_documents({"status": status})

    # ── messages ──────────────────────────────────────────────────────────
    def insert_message(self, doc: Doc) -> Doc:
        self.messages.insert_one(dict(doc))
        return doc

    def list_messages(self, conversation_id: str, include_notes: bool, after_seq: int = 0) -> list[Doc]:
        query: Doc = {"conversation_id": conversation_id, "seq": {"$gt": after_seq}}
        if not include_notes:
            query["role"] = {"$ne": "note"}
        return list(self.messages.find(query).sort("seq", 1))

    def get_message(self, message_id: str) -> Optional[Doc]:
        return self.messages.find_one({"_id": message_id})

    # ── requests ──────────────────────────────────────────────────────────
    def insert_request(self, doc: Doc) -> Doc:
        self.requests.insert_one(dict(doc))
        return doc

    def get_request(self, request_id: str) -> Optional[Doc]:
        return self.requests.find_one({"_id": request_id})

    def update_request(self, request_id: str, fields: Doc) -> Optional[Doc]:
        return self.requests.find_one_and_update({"_id": request_id}, {"$set": fields}, return_document=self._return_after)

    def claim_request(self, request_id: str, now: datetime, stale_before: datetime) -> Optional[Doc]:
        # The condition is part of the update itself, so two team members (or
        # two server processes) cannot both hold the same request.
        return self.requests.find_one_and_update(
            {"_id": request_id, "$or": [{"money_lock_at": None}, {"money_lock_at": {"$lt": stale_before}}]},
            {"$set": {"money_lock_at": now}},
            return_document=self._return_after,
        )

    def list_requests(self, conversation_id: str) -> list[Doc]:
        return list(self.requests.find({"conversation_id": conversation_id}).sort("created_at", 1))

    def find_pending_request(self, user_key: str, order_id: str, kind: str) -> Optional[Doc]:
        return self.requests.find_one({"user_key": user_key, "order_id": order_id, "type": kind, "status": "pending"})

    def ping(self) -> bool:
        try:
            self._db.command("ping")
            return True
        except Exception:
            return False
