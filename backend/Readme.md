# Nitya Samagri backend

REST + WebSocket API for the Nitya Samagri store. Express + TypeScript,
MongoDB (Mongoose), Redis.

## Stack

- Express 4 + TypeScript
- MongoDB via Mongoose 8 — models in `src/database/models/`
- Redis (ioredis) — product cache, login lockout, refresh tokens, WebSocket fan-out
- JWT access + refresh tokens; customer phone OTP through Firebase Auth
- Razorpay (payments), Eshopbox (shipping), Gmail SMTP via Nodemailer (email)
- WebSocket server for live order updates (`src/websocket/`)
- Jest + Supertest for tests

## Getting started

```bash
cp .env.example .env    # MONGO_URI, JWT secrets, FIREBASE_*, RAZORPAY_* …
npm install             # from the repo root (npm workspaces)
npm run dev             # http://localhost:4000
```

Needs MongoDB and Redis running. From the repo root:

```bash
docker compose -f devops/docker/docker-compose.dev.yml up -d mongodb redis
```

Orders, cancellations, stock updates and payment confirmation use MongoDB
transactions, which only work on a replica set (MongoDB Atlas, or a local
`mongod --replSet`), not on a plain standalone server.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start with hot-reload (ts-node-dev) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled build |
| `npm run seed` | Seed a demo admin user, category and product |
| `npm test` | Run the Jest suite |
| `npm run lint` | ESLint (no config file in this folder yet) |

Server scripts (deploy, rollback, backup, smoke test) live in `devops/scripts/`.

## Structure

```
src/
├── server.ts          starts the server (DB connection, HTTP, WebSocket)
├── app.ts             builds the Express app (security, body parsing, rate limit)
├── routes.ts          mounts every module under /api/v1
├── config/            env (validated at boot), database, redis, firebase, permissions
├── modules/           one folder per feature
│   └── <feature>/
│       ├── <feature>.routes.ts       URLs + who may call them + validation
│       ├── <feature>.controller.ts   request in, response out
│       ├── <feature>.service.ts      business logic and database access
│       └── <feature>.schema.ts       Zod input validation
├── integrations/      Razorpay, Eshopbox, mail (Gmail SMTP)
├── notifications/     what customers and the team are told (email, live alerts)
├── jobs/              background tasks (cancel unpaid orders)
├── database/          models + seed
├── middlewares/       auth, roles, validation, errors, rate limit
├── cache/             Redis cache helpers
├── websocket/         live updates
└── utils/             AppError, logger, paginate, slugify, validators
tests/                 unit + integration
```

### How a request flows

```
Request → Route → Controller → Service → Model (MongoDB)
                                  ├──→ Integrations (Razorpay, Eshopbox, mail)
                                  └──→ Notifications (email, live alerts)
```

- **Routes** only say the URL, who may call it and which schema validates it.
- **Controllers** are thin: read the request, call one service, send the response.
- **Services** hold the business logic and are the only layer that touches
  models and integrations.
- **Config** is read through `config/env.ts`, not `process.env`.
- **Errors**: throw `AppError(message, status)`; `middlewares/error.middleware.ts`
  turns every error into `{ success: false, message, errors? }`.

Every module follows this layout except `health` (one small file). Two
modules share an address with another: `inventory` is served under
`/products`, and `customers` under `/auth/admin/users`.

### Endpoints added in the backend rework

| Endpoint | For |
|---|---|
| `PATCH /auth/me` | A person edits their own name / email |
| `PATCH /auth/admin/users/:id/status` | Block or unblock a customer |
| `POST /team/members/:id/reset-password` | New temporary password for a staff member |
| `POST /coupons/validate` | Check a coupon against the cart before ordering |
| `GET /products/admin/stock-logs` | Stock history across all products |
| `POST /products/admin/receive` | Receive a supplier delivery (many products at once) |
| `GET /reviews/admin/all`, `PATCH`/`DELETE /reviews/admin/:id` | Hide, show or remove reviews |
| `GET /settings`, `PATCH /settings` | Store details: name, GSTIN, address, support contact, invoice prefix |
| `GET /settings/public` | Store name and support contact for the storefront |
| `GET /orders/:orderId/invoice` | The GST invoice as data; add `?format=html` for a printable page |
| `POST /media/upload-url` | A signed link for uploading one photo to S3 |

Changed: products now carry `images`, `imageUrl`, `rating` and
`reviewCount`; `POST`/`PATCH /products` accept `images` and (on edit)
`variants`; `PATCH /products/:id/stock` accepts `variantId`;
`GET /integrations/shipping/track/:orderId` needs a login.

### Who may do what

- **Customers** sign in with phone + password or phone OTP (Firebase).
  **Staff** sign in with an `@adminns.in` email and password.
- **Sessions**: a 15-minute access token plus a refresh token kept in Redis.
  Each refresh re-reads the account, so a blocked account cannot renew and a
  changed role is picked up. Blocking someone deletes their refresh token.
- **Admin routes check permissions** (`requirePermission` in
  `middlewares/rbac.middleware.ts`, list in `config/permissions.ts`) against
  the database on every request, so a change by the super admin applies at
  once. A member with no saved permissions gets their role's defaults.
- **Team & Roles** stays super-admin only.
- **Public content** (`GET /cms/:resource`) returns only live items to
  visitors and everything to signed-in staff.

### How orders and money work

- **Totals and status rules** are plain functions in `modules/orders/order.rules.ts`.
- **Stock and coupon holds**: taken when an order is placed, given back once
  when it is cancelled, returned, or fully refunded before shipping
  (`modules/orders/order.stock.ts`).
- **Unpaid online orders** are cancelled after `UNPAID_ORDER_MINUTES`
  (default 30) by `jobs/unpaidOrders.job.ts`, which frees their stock.
- **Payments** are recorded once, whether the browser (`/payments/verify`)
  or Razorpay's webhook reports them first.
- **Cancelling a paid order refunds it automatically** through Razorpay; if
  that fails, the order timeline says so and the team is alerted.
- **Cash on delivery** orders become paid when marked delivered.

### Cart (signed-in customers)

The cart of a signed-in customer is kept on the server (`modules/cart`,
model `Cart`, one per customer), so it is the same on every device. All
routes need a login and only touch the cart of the person in the token.

| Endpoint | For |
|---|---|
| `GET /cart` | The cart with live name, photo, price, stock and status per line, plus totals |
| `POST /cart/items` | Add one product `{ productId, variantId?, qty, seenPrice? }`; refused with a reason if it can't be added |
| `POST /cart/items/bulk` | "Add selected" / "Add all": `{ items: [...] }`, each added or refused on its own |
| `PATCH /cart/items/:id` | Change a line's quantity (checked against stock) |
| `DELETE /cart/items/:id` | Remove a line |
| `DELETE /cart` | Empty the cart |
| `POST /cart/merge` | Move a guest's browser cart in at sign-in; takes what fits |

- A line stores only product, pack size and quantity. Price and stock are
  read fresh every time, and checkout prices the order from the database
  again. `seenPrice` is never used as a price — only compared, so the
  answer can say "the price has changed since you saw it".
- Each line has a `status`: `ok`, or why it can't be bought as it is
  (`out_of_stock`, `not_enough_stock`, `not_for_sale`, `not_found`, …) with a
  `message`. Totals count only `ok` lines, worked out as checkout does.
- Limits (`modules/cart/cart.rules.ts`): 10 of one item (product + pack size)
  per order, 50 different items, 40 items per bulk request. `POST /orders`
  checks the same 10 and 50, and adds up an item sent twice before checking.
  A cart saved when the limit was 50 is shown and saved at 10. The storefront
  (`apps/web/lib/cartStore.ts`, `lib/scannerFlow.js`) and the list scanner
  (`cart_scanner/src/normalize.py`, `schemas.py`) keep copies of these numbers.
- Ordered items leave the cart when a cash-on-delivery order is placed, or
  when an online order is paid — not before, so a failed payment loses nothing.

### Matching shopping-list names (`POST /products/match`)

For the AI list scanner (`cart_scanner/`) and the storefront's "search
again". Signed-in customers only. Send up to 30 names:
`{ items: [{ name, alternatives?, sizeHint? }] }`. For each name the answer
has `status` (`matched` / `not_found`), the active products that match
(brand, photo, and per pack size: `variantId`, price, MRP, discount,
stock), and `sizes` — the pack sizes on offer, grouped across products so
"1 kg" and "1000 g" are one choice — plus `suggestedSize` when the size
written on the list is one we stock. Nothing is invented: names are matched
on product names and search tags (`modules/products/product.match.ts`).
Hindi or Hinglish names (e.g. "सरसों तेल", "sarso tel") match when they
are in a product's search tags in the admin panel.

### Photo uploads (AWS S3)

Photos go from the admin's browser straight to the bucket; the API only
signs a link (`integrations/s3.ts`, no AWS package needed):

1. `POST /media/upload-url` with `{ folder, contentType }` → `{ uploadUrl, headers, publicUrl }`
2. the browser sends the file with `PUT uploadUrl` and those `headers`
3. `publicUrl` is saved on the product (`images: [{ url }]`), category, banner …

JPG, PNG and WebP only; a link is valid for 5 minutes and for one file type.

The bucket needs two things set once in the AWS console:

- **CORS**, so the admin site may upload:
  `AllowedMethods: ["PUT"]`, `AllowedHeaders: ["*"]`,
  `AllowedOrigins: ["https://adminns.in"]` (add `http://localhost:3001` for local work).
- **Public read** for the photos — either a bucket policy allowing
  `s3:GetObject` to everyone, or a CloudFront distribution in front of the
  bucket with its address in `MEDIA_BASE_URL`.

The IAM user behind `AWS_ACCESS_KEY_ID` only needs `s3:PutObject` on this bucket.

### Pandit registration (`/pandit-applications`)

New Pandits apply from the Pandit Dashboard (`panditji.nityasamagri.in/register`).
An application is **not** an account: nobody can sign in with it until the
team approves it. Public routes, no sign-in — the Firebase phone-OTP token sent
with each call proves the mobile number (Indian numbers only).

| Endpoint | For |
|---|---|
| `POST /pandit-applications/check` | `{ idToken }` → `{ phone, status, appliedAt?, reason? }`, status `new` / `partner` / `pending` / `declined` / `other_account` |
| `POST /pandit-applications` | The form: multipart with `data` (answers as JSON, incl. `idToken`) and optional `photo` (JPG/PNG/WebP ≤ 5 MB); a plain JSON body works too |
| `GET /admin/pandits/applications` | Team list: `?status=pending\|approved\|declined&q=&page=&limit=` (`partners.manage`) |
| `GET /admin/pandits/applications/:applicationId` | One application |
| `POST /admin/pandits/applications/:applicationId/approve` | `{ rate? }` — creates the Pandit with `createPandit()` (Pandit ID, rate, QR, welcome notice) |
| `POST /admin/pandits/applications/:applicationId/decline` | `{ reason }` — the applicant sees the reason when they try to sign in |

- Model `PanditApplication` (`database/models/PanditApplication.ts`), one per
  mobile number: `pending` → `approved` (linked to the new Pandit) or `declined`.
- The number is checked again on submit, and must not already be a partner,
  have an application, or belong to a customer/staff account (the same rule
  as "Add Pandit").
- On approval the applicant's photo waits for the usual photo check, and an
  email they typed gets the "confirm your email" link — it is only used once
  opened. Anything that fails after the account is made comes back as
  `warnings`, not an error.
- `POST /auth/pandit/otp/verify` for a number with an application answers
  403 with `code: "application_pending"` or `"application_declined"`
  (+ `details.appliedAt`, `details.reason`), so the Dashboard shows the right screen.
- Errors may carry `code` and `details` (`utils/AppError.ts`); the error
  middleware sends them as they are.
- Limits per connection: 30 checks / 15 min, 5 applications / hour.

### Invoices

- An invoice needs the store's GSTIN and address, set once in Settings.
- The invoice number (`NS/2026-27/000123`, one series per financial year) is
  given the first time an invoice is opened, and never changes.
- GST is split into CGST + SGST when the delivery state is the store's
  state, and shown as IGST otherwise (`modules/invoices/invoice.rules.ts`).
- There is no PDF library: `?format=html` returns a printable A4 page, and
  the browser's "Save as PDF" makes the PDF.

## Known gaps

1. Replaced or removed photos are not deleted from the S3 bucket; they stay
   there unused.
2. `eshopbox.service.ts` tracking and webhook field names are best-effort;
   verify against a real payload from the Eshopbox workspace.
3. Models with no API yet: pandit booking, wishlist, loyalty log, returns,
   support tickets.
4. Tests cover validation, health, 404, the product cache and the pure
   rules (totals, order status flow, permissions) — nothing yet that runs
   orders or payments against a database.
5. Customers get emails and live updates only; no SMS is sent (Twilio was
   removed). A customer without an email on file gets no order emails.
6. Pandit registration: the team is not emailed when an application arrives,
   and the applicant gets no message when it is approved or declined (they
   learn it when signing in, or from the team's call). The admin panel page
   for applications is not built yet — the API above is ready.
7. Photos sent with a declined (or abandoned) application stay in the S3 bucket.