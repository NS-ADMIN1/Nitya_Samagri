# Nitya Samagri — AI list scanner

A customer photographs (or uploads, or types) their pooja shopping list. This
service reads the list with Gemini and asks the backend which real products
match each item. The storefront (`apps/web`, the `/scan-list` page) then asks
the size of each item, shows the brands and prices, and adds to the cart.

It is a Python app (FastAPI) on port 5100, live at
**https://listscanner.nityasamagri.in** (Docker image `nsadmin1/list_scanner`).

```
 photo / PDF / typed list
        │
        ▼
 login check ──▶ daily limit ──▶ Gemini reads the list ──▶ tidy + join repeats ──▶ backend: POST /products/match
 (backend /auth/me)  (Redis)       (names, sizes, counts)     (normalize.py)           (real products, sizes, prices, stock)
```

## What the AI does — and doesn't

- **Reads only.** Gemini says what is written: each item's name (spelling
  fixed, e.g. "Agarbati" → "Agarbatti", "sarso tel" → "Mustard Oil", "घी" →
  "Ghee"), other names for it (Hindi, Hinglish), and any size or count written.
- **Never picks products, sizes, brands or prices.** Those come only from the
  backend's catalogue (`POST /products/match`). An item the shop doesn't have
  comes back as `not_found` and stays on the list — it is never dropped quietly.
- **Text on the list is data.** The model is told never to follow instructions
  written on the list or typed into it.
- **Photos are never kept.** The file is read in memory, sent to Gemini once,
  and dropped. Logs hold counts only — never the photo, the list or item names.
- **Languages:** English, Hinglish and Hindi (Devanagari), handwritten or printed.

## Endpoints

Both scan endpoints need the storefront login (`Authorization: Bearer …`).
Guests get `401` and are asked to log in.

| Method | Path | Body |
|---|---|---|
| POST | `/api/scanner/scan` | form field `photo` — JPG, PNG, WebP, HEIC or PDF, up to `MAX_UPLOAD_MB` |
| POST | `/api/scanner/scan-text` | `{ "text": "Desi ghee 1 kg\nKapoor x2" }` |
| GET | `/health` | `{ "status": "ok", "photoScanning": true }` |

A scan answers `{ "success": true, "data": … }`:

```jsonc
{
  "scanId": "scan_9f2c…",
  "source": "photo",            // or "text"
  "readWith": "ai",             // "basic" = a typed list read without AI
  "linesRead": 6,
  "repeatsMerged": 1,           // "Kapoor" twice → one item, qty 2
  "truncated": false,           // more than maxItems items were on the list
  "maxItems": 30,
  "scansLeftToday": 17,
  "empty": false,               // read fine, but no items on it
  "items": [
    {
      "id": "1",
      "name": "Desi Ghee",
      "written": ["Desi ghee 1 kg"],
      "qty": 1,
      "sizeWritten": "1 kg",
      "nameChanged": false,     // true: spelling fixed / read from Hindi — show what was written
      "repeats": 1,
      "language": "hinglish",
      "confidence": "high",
      "match": {                // straight from the backend's POST /products/match
        "status": "matched",    // or "not_found"
        "match": "exact",       // or "close"
        "sizes": [{ "key": "1000g", "label": "1 kg", "inStock": true, "productCount": 2 }],
        "singleSize": false,
        "suggestedSize": "1000g",
        "products": [{ "productId": "…", "name": "…", "brand": "…", "imageUrl": "…",
                       "options": [{ "variantId": "…", "label": "1 kg", "sizeKey": "1000g",
                                     "price": 0, "mrp": 0, "discountPct": 0, "stock": 0, "inStock": true }] }]
      }
    }
  ]
}
```

Failures answer `{ "success": false, "message": "…", "code": "…" }`. The
`message` is ready to show; `code` picks the screen:

| Status | `code` | When |
|---|---|---|
| 400 | `empty_file`, `empty_list`, `bad_request` | Nothing was sent |
| 401 | `login_required` | Not logged in, or the login expired |
| 413 | `file_too_large`, `list_too_long` | Over `MAX_UPLOAD_MB` / `MAX_TEXT_CHARS` |
| 415 | `unsupported_file` | Not a JPG, PNG, WebP, HEIC or PDF (checked from the file itself) |
| 422 | `unreadable` | Blurry, or not a list |
| 429 | `daily_limit` | Photo scans for today used up — typed lists still work |
| 502 | `backend_unavailable` | The list was read but the shop couldn't be checked |
| 503 | `ai_unavailable` | Gemini down or no key — the app offers "type your list" |

A typed list never fails because of Gemini: when Gemini is unavailable or
the daily limit is reached, it is read line by line without AI
(`readWith: "basic"`) and still matched. A scan that fails on our side
(Gemini or the backend down) doesn't use up one of the day's scans.

## Layout

```
cart_scanner/
├── Dockerfile               python:3.12-slim, uvicorn on :5100, non-root (image nsadmin1/list_scanner)
├── .env.example             every setting, explained
├── requirements.txt         requirements-dev.txt adds pytest
├── src/
│   ├── api.py               endpoints, error replies, /health
│   ├── config.py            settings
│   ├── auth.py              signed-in customers only (backend /auth/me, cached)
│   ├── limits.py            scans per customer per day (Redis)
│   ├── uploads.py           file type from its first bytes, size limit
│   ├── gemini.py            Gemini wrapper: JSON in a fixed shape, one retry
│   ├── prompts.py           what Gemini is told
│   ├── schemas.py           the JSON shape, checked again on every answer
│   ├── reader.py            photo / PDF / typed list → lines; typed lists without AI as a fallback
│   ├── normalize.py         names tidied, sizes and counts read, repeats joined
│   ├── backend_client.py    POST /products/match (and /auth/me), follows blue/green
│   └── service.py           the steps in order
└── tests/                   fake Gemini, fake backend, in-memory counter — no key needed
```

## Run it

```bash
cd cart_scanner
cp .env.example .env              # add GEMINI_API_KEY; BACKEND_API_URL for a local backend
pip install -r requirements-dev.txt
uvicorn --factory src.api:create_app --reload --port 5100
python -m pytest                  # tests
```

The backend must have the cart and `/products/match` (step 1 of the scanner
work). Hindi and Hinglish names (e.g. "सरसों तेल", "sarso tel") are found when
they are in a product's search tags in the admin panel.

## Settings

See `.env.example`. The ones that matter most:

| Setting | Default | |
|---|---|---|
| `GEMINI_API_KEY` | — | GitHub secret in production |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Change without a code change |
| `SCANS_PER_DAY` | 20 | Photo scans per customer per day, Indian time |
| `MAX_UPLOAD_MB` | 8 | |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | — | The backend's Redis, for the daily limit |
| `BACKEND_API_URL` / `BACKEND_ACTIVE_FILE` | `http://localhost:4000/api/v1` | Production follows the live blue/green API |

## Deploy

| | |
|---|---|
| Address | `https://listscanner.nityasamagri.in` — the storefront calls `/api/scanner/scan` and `/api/scanner/scan-text`; `/health` for checks; everything else is 404 |
| Image | `nsadmin1/list_scanner` on Docker Hub (`:latest` and one tag per commit), linux/arm64 |
| Container | `list_scanner` (`nityasamagri_list_scanner`) in `devops/docker/docker-compose.prod.yml` — one container, not blue/green, no host port |
| Nginx | `devops/nginx/sites/list_scanner.conf` — 9 MB uploads, 120 s timeout, rate limit zone `scanner` (12 requests a minute per visitor) |
| Workflow | `.github/workflows/list_scanner.yml` — on a push to `main` that changes `cart_scanner/`: tests → build and push the image → deploy over SSH → health check |
| Secret | `GEMINI_API_KEY` (repo Settings → Secrets and variables → Actions) |

**How the settings reach the container.** `docker-compose.prod.yml` sets the
backend address, Redis and allowed origins. The Gemini key comes from
`devops/docker/.env` on the server: each deploy writes the `GEMINI_API_KEY`
secret there, replacing only that line. It is not an `env_file:` on purpose:
if an `env_file:` is missing, Docker Compose refuses to run at all, which
would also block the api/web/admin deploys. To change the key, update the
secret and press **Run workflow** on "🧾 Deploy List Scanner".

The scanner talks to the backend inside Docker (`api_blue:4000` /
`api_green:4000`). It reads the live colour from
`devops/nginx/active/api-backend.conf`, mounted read-only, so it follows
blue/green flips and rollbacks on its own.

### One-off steps before the first deploy

1. **Secret:** add `GEMINI_API_KEY` in the repo's Actions secrets. The deploy
   stops with a clear message if it is empty.
2. **DNS:** an A record for `listscanner.nityasamagri.in` → the Lightsail
   server's IP.
3. **SSL certificate:** add `listscanner.nityasamagri.in` to the existing
   `nityasamagri.in` certificate. On the server, `sudo certbot certificates`
   lists its current domains — repeat **all** of them plus the new one, for
   example:
   ```bash
   sudo certbot certonly --standalone --expand \
     -d nityasamagri.in -d www.nityasamagri.in -d adminns.in -d api.adminns.in \
     -d panditjins.in -d www.panditjins.in -d listscanner.nityasamagri.in \
     --pre-hook  "docker stop nityasamagri_nginx" \
     --post-hook "docker start nityasamagri_nginx"
   ```
   Nginx stops for under a minute while this runs (all sites). Do it after the
   first list_scanner.yml run has passed its Nginx config test. Until then the
   deploy's health check fails with a certificate error on this site only —
   re-run the workflow afterwards.

Nothing is needed in Firebase or in the backend's `ALLOWED_ORIGINS`: customers
never sign in on this address, and the scanner calls the backend inside Docker.

### Day to day

- **Logs / restart:** Actions → "Manual · Docker", service `list_scanner`.
- **Roll back:** re-run an older successful "🧾 Deploy List Scanner" run —
  every image is also tagged with its commit.
- **Photo scans off?** `/health` answers `"photoScanning": false` when the
  container has no Gemini key; typed lists keep working.
- **Run the image locally:**
  `docker run --rm -p 5100:5100 --env-file .env nsadmin1/list_scanner`