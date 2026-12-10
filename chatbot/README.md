# Nitya Samagri — help chat service

The storefront's help chat (`apps/web/components/help/`) and the admin
panel's **Help chats** inbox (`apps/admin/app/help-chats/`) both talk to this
service. It is a Python app (FastAPI) served at `chat.nityasamagri.in`
behind `devops/nginx/sites/chatbot.conf`, on port 5000.

The assistant is the multi-agent workflow from
[Ticketresolver](https://github.com/ashishdwivedi2410/Ticketresolver)
(LangGraph + the Anthropic API), adapted to Nitya Samagri:

```
 message ──▶ Triage ──▶ Research ──▶ Action ──▶ Reviewer ──▶ reply
            (classify)  (policies)  (tools)    (QA check)
               │                      │  ▲         │
               │                      │  └─revise──┤
               └── needs a person ────┴────────────┴──▶ hand to the team
```

| Agent | What it does here |
|---|---|
| Triage | Topic, urgency, and whether a person must take the chat (asked for one, upset, safety) |
| Research | Finds the related sections in `src/knowledge/*.md` (keyword search) |
| Action | Looks up the customer's own orders and tracking, raises return/refund **requests**, or hands over |
| Reviewer | Approves the reply only if every fact comes from the policies or the order data; if its answer cannot be read, the reply is **not** approved |

### What the assistant can and cannot do

- It reads orders **with the customer's own login**, so it can only ever see that customer's orders.
- It **never refunds, returns or cancels** anything by itself. It raises a request; the team approves or rejects it in the inbox.
- When a team member **approves a refund request, the refund is sent** — through the backend's `POST /payments/refund`, with that team member's own login, so only someone with the backend's `orders.manage` permission can approve one. If the refund does not go through, the request stays pending. Approving a **return** request sends no money; once the item is back the team presses **Send refund** on the approved request. Orders paid in cash cannot be refunded from here — the team is told to refund by hand.
- It only states policies written in `src/knowledge/`. Files still marked `<!-- PLACEHOLDER -->` are ignored, so until the real policies are added, policy questions go to the team.
- Guests (not logged in) can chat, but cannot have orders looked up.
- With no `AI_API_KEY`, the service still works: every chat goes straight to the team.
- It hands over to the team after `MAX_BOT_TURNS` replies, when a photo arrives, when a request is raised, or whenever it is unsure. From then on it stays quiet.

## Layout

```
chatbot/
├── Dockerfile             python:3.12-slim, uvicorn on :5000
├── requirements.txt       requirements-dev.txt adds pytest
├── .env.example           every setting, explained
├── src/
│   ├── api.py             HTTP endpoints (customer + team) and /health
│   ├── service.py         chat rules; the JSON shapes the two frontends read
│   ├── auth.py            logins checked through the backend's /auth/me; guest tokens
│   ├── backend_client.py  orders and tracking from the backend API
│   ├── store.py           MongoDB collections chat_conversations / _messages / _requests / _counters
│   ├── photos.py          customer photos on S3 (private, expiring links)
│   ├── graph.py           the LangGraph flow
│   ├── agents/            triage, researcher, action, reviewer
│   ├── tools.py           the Action agent's tools
│   ├── llm.py             Anthropic wrapper + safe JSON reading
│   ├── knowledge_base.py  policy search
│   └── knowledge/         ← the policies (see knowledge/README.md)
└── tests/                 fakes for MongoDB, backend, S3 and the model — no API key needed
```

## Endpoints

Customer (`apps/web/lib/chatApi.ts`) — `Authorization: Bearer <customer token>` or `X-Chat-Guest`:

| Method | Path | |
|---|---|---|
| POST | `/api/chat/conversations` | start a chat `{topic, orderId?, text?}` (guests get a `guestToken`) |
| GET | `/api/chat/conversations` | the customer's chats |
| GET | `/api/chat/conversations/{id}` | one chat with its messages |
| GET | `/api/chat/conversations/{id}/messages?after=<id>` | new messages |
| POST | `/api/chat/conversations/{id}/messages` | send `{text}` |
| POST | `/api/chat/conversations/{id}/photos` | form field `photo` (JPG/PNG/WebP, ≤ 5 MB) |
| POST | `/api/chat/conversations/{id}/feedback` | `{solved: true/false}` |

Team (`apps/admin/lib/helpChats.ts`) — staff token; roles super_admin, admin, support:

| Method | Path | |
|---|---|---|
| GET | `/api/chat/admin/summary` | `{waiting}` for the sidebar |
| GET | `/api/chat/admin/conversations?view=open\|mine\|solved&q=&page=&limit=` | the inbox |
| GET | `/api/chat/admin/conversations/{id}` | chat, messages incl. notes, requests |
| PATCH | `/api/chat/admin/conversations/{id}` | `{priority}` |
| POST | `/api/chat/admin/conversations/{id}/reply` · `/note` · `/assign` · `/solve` | |
| POST | `/api/chat/admin/requests/{id}/decision` | `{decision: approved\|rejected, note?, refundAmount?}` — approving a refund request sends the refund |
| POST | `/api/chat/admin/requests/{id}/refund` | `{amount?}` — send the refund for an approved request |

## Run it

```bash
cd chatbot
cp .env.example .env          # add AI_API_KEY; MONGO_URI/BACKEND_API_URL for a local backend
pip install -r requirements-dev.txt
uvicorn --factory src.api:create_app --reload --port 5000
python -m pytest              # tests
```

With Docker (from the repo root): `docker compose -f devops/docker/docker-compose.dev.yml up -d chatbot`
(needs `chatbot/.env`).

## Deploy

`.github/workflows/chatbot.yml` runs on pushes to `main` that touch `chatbot/`:
tests → arm64 image `nsadmin1/chatbot` → on the server, writes `AI_API_KEY`
from the GitHub secret into `chatbot/.env`, pulls and restarts the `chatbot`
container, and checks `https://chat.nityasamagri.in/health`.

In production the container reads `devops/nginx/active/api-backend.conf`
(mounted read-only) so its backend calls follow the live blue/green API
color over the internal network.
