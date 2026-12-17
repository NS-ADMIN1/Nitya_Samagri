# Nitya Samagri — Pandit Partner Portal

A private portal for Pandits who refer customers to Nitya Samagri, live at
**https://panditji.nityasamagri.in** (not on adminns.in). A Pandit
shares a personal QR code or link; when the families they serve register and
order, the Pandit earns a commission on every order. The portal shows their
commission, earnings, payouts, referred customers and orders, and lets them
download and share their QR code.

Next.js (App Router) in the same monorepo as `apps/web` and `apps/admin`, and
built the same way as `apps/admin`. It talks to the `backend` API over REST.

Approved UI/UX design: https://claude.ai/artifact/JHsR6jQtXGb9SoJBzcKceq

> **Status:** the frontend is complete and the backend routes it calls are
> built (`backend/src/modules/pandit`, see [Backend routes](#backend-routes)).
> Deploy files are in place (`.github/workflows/panditji.yml`); a few one-off
> server steps are left before it is live — see [Known gaps](#known-gaps).

## Stack

- Next.js 16 + React 18, TypeScript (strict)
- Tailwind CSS — navy + gold brand palette with saffron highlights
  (`tailwind.config.ts`, `app/globals.css`, `lib/theme.ts` — change together)
- Fonts: Inter (text) and Playfair Display (headings), via `next/font`
- SWR for data fetching and caching
- Firebase client SDK for mobile-OTP sign-in (same Firebase project as the
  storefront and admin)
- No component library, no icon package, no chart package — shared pieces
  live in `components/ui/`; icons are inline SVG; charts are plain HTML bars

## Getting started

```bash
cp apps/panditji_DashBoard/.env.example apps/panditji_DashBoard/.env.local   # fill in the values
npm install                                   # from the repo root (adds this workspace to package-lock.json)
cd apps/panditji_DashBoard && npm run dev     # http://localhost:3002
```

Needs the `backend` API at `NEXT_PUBLIC_API_URL` (with or without `/api/v1`).
Without the Firebase values, only email sign-in works.

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend address, e.g. `http://localhost:4000` |
| `NEXT_PUBLIC_STORE_URL` | Storefront address (default `https://nityasamagri.in`) |
| `NEXT_PUBLIC_APP_URL` | This portal's own address — live: `https://panditji.nityasamagri.in` |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase web config (same values as `apps/admin`) |
| `NEXT_PUBLIC_FIREBASE_TENANT_ID` | Identity Platform tenant for Pandits: `Pandit-ye501`. Without it, mobile OTP sign-in is turned off |

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start with hot reload on port **3002** (web is 3000, admin 3001) |
| `npm run build` | Production build (`output: "standalone"`) |
| `npm start` | Run the production build on port 3002 |
| `npm run lint` | `next lint` |
| `npm run type-check` | `tsc --noEmit` |

## Structure

Same layout as `apps/admin`: routes in `app/`, screen pieces in
`components/`, backend calls and helpers in `lib/`.

```
app/
├── layout.tsx            Fonts, metadata (never indexed), theme colour
├── globals.css           Tailwind + base styles, loading shimmer
├── login/                OTP sign-in (mobile or email, English / हिन्दी)
├── register/             New Pandit registration: 4 steps + "Application received" (no sign-in needed)
├── dashboard/            Greeting, 8 numbers, earnings chart, activity, next payout, QR card
├── qr-code/              QR card preview + styles, link, PNG/PDF downloads, WhatsApp, performance
├── commissions/          Rate (read-only), calculator, stages, commission history
├── earnings/             Balances, withdraw, next payout, rules, payout methods, recent payouts
├── payouts/              Payout History (all payouts, filters, statement)
├── referrals/            Referral numbers, monthly joins, QR vs link, customer list
├── orders/               Order counts, order list, order detail side panel
├── profile/              Personal details · Bank & UPI · Verification & security (?tab=bank|verify)
└── notifications/        Notification centre + WhatsApp / email choices

components/
├── layout/               PanditShell (frame for every page), Sidebar, Topbar, MobileNav, RequireAuth,
│                         BrandMandala (sign-in and registration panel)
├── ui/                   Avatar, Button, Card, ChipPicker, DataTable, DateRangeSelect, Drawer, EmptyState,
│                         Field, FilterChips, Icon, Modal, Notice, Pager, SearchInput, Skeleton, StatCard,
│                         StatusBadge, Tabs, Toast
├── register/             RegisterLayout, StepList, VerifyMobileStep, AboutYouStep, PhotoPicker,
│                         WhereYouServeStep, ReviewStep, ApplicationSent, ApplicationStatus
├── login/  dashboard/  qr/  commissions/  earnings/  referrals/  orders/  profile/  notifications/

lib/
├── apiBase.ts, api.ts    Backend address; fetch wrapper (token, auto-refresh on 401, file downloads)
├── panditAuth.ts         Session (localStorage) + OTP sign-in + logout
├── firebase.ts           Firebase SMS OTP (mobile sign-in only)
├── nav.ts                Sidebar, bottom bar and "More" menu
├── theme.ts, format.ts   Brand values and support contacts; ₹ (Indian grouping), dates, counts
├── status.ts             Wording + colour for commission, order, payout, referral, verification status
├── types.ts, i18n.ts     Shared data shapes; English / Hindi sign-in text
├── register.ts           Registration form: answers, checks, draft kept in the tab, the two backend calls
├── registerText.ts       English / Hindi registration text
└── dashboard.ts, commissions.ts, earnings.ts, referrals.ts, orders.ts, profile.ts,
    notifications.ts, qr.ts   One file per area: its data shapes and backend calls

public/                   brand/ logos and favicons (copied from apps/admin)
```

A new page only needs to wrap its content in `PanditShell`:

```tsx
<PanditShell title="My Commissions" subtitle="…">
  …page content…
</PanditShell>
```

`PanditShell` adds the sign-in check, the sidebar (computer) or bottom bar
(phone), the title bar with the notification bell, and toasts.

## Rules built into every screen

1. **Rates are read-only.** Pandits see their commission rate but can never
   change it. Only the Super Admin sets or changes it.
2. **Own data only.** Every call is for the signed-in Pandit; the backend must
   scope every query to the Pandit in the token.
3. **Money is worked out on the server.** Commission amounts, balances, totals
   and payouts all come from the backend. The only sum in the browser is the
   example on the Commissions page ("try an order amount").
4. **Customer privacy.** Referred customers are shown as first name + last
   initial + customer ID only. No phone, address, items or payment details.
5. **QR codes come from the backend.** The QR image, PNG card and PDF are made
   by the backend from the Pandit's own ID, so credit cannot be moved.
6. **Bank and UPI details are masked** and every change is verified before
   any money is sent.

## Sign-in

OTP only, no passwords — the same model as the storefront and the admin panel:

- **Mobile:** Firebase sends the SMS; its ID token goes to `POST /auth/pandit/otp/verify`.
- **Email:** `POST /auth/pandit/email-code/send`, then `POST /auth/pandit/email-code/verify`.

When Firebase refuses to send the SMS (here and on `/register`), the card
says why — wrong number, too many tries, no internet, or our set-up — using
`otpSendErrorText` in `lib/firebase.ts` and the wording in `OTP_SEND_TEXT`
(`lib/i18n.ts`). Set-up and unknown problems end with Firebase's short code,
e.g. `(unauthorized-domain)`, and the full code is logged to the browser
console as `[pandit-otp]`. The usual set-up codes: `unauthorized-domain` →
add `panditji.nityasamagri.in` under Firebase → Authentication → Settings →
Authorized domains; `operation-not-allowed` → Phone sign-in is off or India
is blocked by the SMS region policy; `billing-not-enabled` → SMS needs the
Blaze plan.

Only accounts the Super Admin has created and approved (role `pandit`) may
sign in, and email sign-in works for the Pandit's verified email only.
These routes never create an account. A number that sent the registration
form but isn't approved yet is refused with `code: "application_pending"`
(or `"application_declined"` with the team's reason), and the sign-in card
shows that screen instead of an error. The session (access +
refresh token) is kept in `localStorage` under `nitya_pandit_session`;
`lib/api.ts` renews it with `POST /auth/refresh` and `PanditShell` signs the
Pandit out if the server refuses it. Logout calls `POST /auth/logout` and
clears every cached screen.

## Registration (`/register`)

New Pandits apply here; nobody can sign in until the team approves them.
Approved UI/UX design: https://claude.ai/artifact/H3FsWChmSf7vBG2bsx3nVh

1. **Verify mobile** — Firebase SMS OTP, then `POST /pandit-applications/check`
   with the ID token. A new number goes on; an existing partner, an
   application under review or declined, or a number with a customer/staff
   account gets its own screen (`components/register/ApplicationStatus.tsx`).
   The browser stays signed in to Firebase until the form is sent.
2. **About you** — photo (optional, JPG/PNG/WebP ≤ 5 MB), name, email
   (optional), years of experience, languages and poojas (the My Profile
   lists in `lib/profile.ts` + "Other"), a few words (optional, ≤ 300).
3. **Where you serve** — city, state, PIN code, address (optional).
4. **Review & submit** — Edit links per part, two tick boxes, then
   `POST /pandit-applications` (multipart: `data` = answers as JSON with a
   fresh ID token, optional `photo`).

Answers are kept in this browser tab (`sessionStorage`, never the photo or
the token), so a reload continues where the Pandit left off. English or
Hindi, the same saved choice as the sign-in page. Bank, UPI and PAN are not
asked for — they are added in My Profile after approval.

The team approves or declines in the admin panel API
(`/api/v1/admin/pandits/applications`, see `backend/Readme.md`). Approving
creates the Pandit with a Pandit ID and rate, exactly like "Add Pandit".

## Backend routes

Built in `backend/src/modules/pandit` (and the three sign-in routes in
`backend/src/modules/auth`). All are under `/api/v1`, need a valid Pandit
token (except the three sign-in routes and the email confirmation link), and
return `{ data: … }`. `POST /pandit/sessions/logout-others` returns fresh
tokens for the device that asked, which `lib/profile.ts` saves. The exact shapes are the TypeScript
interfaces in the `lib/` file named in the last column.

| Route | Used by | Shape in |
|---|---|---|
| `POST /auth/pandit/email-code/send` · `POST /auth/pandit/email-code/verify` · `POST /auth/pandit/otp/verify` | Sign-in | `panditAuth.ts` |
| `GET /pandit/me` | Every page (name, ID, rate, unread count, status) | `types.ts` `PanditMe` |
| `GET /pandit/dashboard` | Dashboard | `dashboard.ts` |
| `GET /pandit/earnings/chart?period=daily\|weekly\|monthly\|yearly` | Dashboard chart | `dashboard.ts` |
| `GET /pandit/commissions/summary` | Commissions | `commissions.ts` |
| `GET /pandit/commissions?status=&range=&from=&to=&q=&sort=&dir=&page=&limit=` | Commission history | `commissions.ts` |
| `GET /pandit/commissions/export?…` (CSV) | Export CSV | `commissions.ts` |
| `GET /pandit/earnings` | My Earnings (balances, next payout, rules) | `earnings.ts` |
| `GET /pandit/payouts?status=&q=&page=&limit=` | Payouts | `earnings.ts` |
| `POST /pandit/payouts/withdraw` `{ amount, methodId }` | Withdraw | `earnings.ts` |
| `GET /pandit/payouts/statement` (PDF) | Download statement | `earnings.ts` |
| `GET /pandit/referrals/summary` | My Referrals | `referrals.ts` |
| `GET /pandit/referrals?status=&source=&range=&q=&sort=&dir=&page=&limit=` | Customer list | `referrals.ts` |
| `GET /pandit/orders?group=&commission=&range=&q=&sort=&dir=&page=&limit=` | My Orders | `orders.ts` |
| `GET /pandit/orders/:orderId` | Order side panel | `orders.ts` |
| `GET /pandit/orders/export?…` (CSV) | Export CSV | `orders.ts` |
| `GET /pandit/qr` | QR page, dashboard | `qr.ts` |
| `GET /pandit/qr/code.svg` | QR image | `qr.ts` |
| `GET /pandit/qr/card.png?style=&showId=` · `GET /pandit/qr/card.pdf?style=&size=&showId=` | Downloads | `qr.ts` |
| `GET /pandit/profile` · `PATCH /pandit/profile` | My Profile | `profile.ts` |
| `POST /pandit/profile/photo` (multipart `photo`) | Change photo | `profile.ts` |
| `GET /pandit/payout-methods` | Earnings, Profile | `profile.ts` |
| `POST /pandit/payout-methods/bank` · `POST /pandit/payout-methods/upi` | Bank & UPI | `profile.ts` |
| `POST /pandit/sessions/logout-others` | Verification & security | `profile.ts` |
| `GET /pandit/notifications?type=&unread=1&page=&limit=` | Notifications | `notifications.ts` |
| `PATCH /pandit/notifications/:id/read` · `POST /pandit/notifications/read-all` | Mark as read | `notifications.ts` |
| `GET /pandit/notification-preferences` · `PATCH /pandit/notification-preferences` | WhatsApp / email choices | `notifications.ts` |

Status values the backend should send: commission `pending | approved | paid
| void`; payout `processing | processed | rejected`; referral `registered |
first_order | repeat`; verification `verified | pending | failed |
not_added`; orders use the existing `Order.status` values. Date-range filters
send `range=7d|30d|90d|month` (or `custom` with `from`/`to` as `yyyy-mm-dd`),
which the backend works out in Indian time.

## Known gaps

1. **Super Admin pages in `apps/admin` not built:** adding and approving
   Pandits, registration applications, rates, bank/UPI checks, payouts,
   announcements. The API they need is ready at `/api/v1/admin/pandits`
   (`backend/src/modules/pandit-admin`), including `/applications`.
2. **Deploy — one-off steps left.** Live address: **https://panditji.nityasamagri.in**
   (not `panditji.adminns.in`). Already in the repo: the workflow
   `.github/workflows/panditji.yml` (image `nsadmin1/panditji`, one container
   `panditji` in `devops/docker/docker-compose.prod.yml`, not blue/green) and
   the Nginx site `devops/nginx/sites/panditji.conf`. Still to do, once:
   - a DNS **A record** for `panditji.nityasamagri.in` → the Lightsail server's IP;
   - the **SSL certificate**: add `panditji.nityasamagri.in` to the existing
     `nityasamagri.in` certificate. On the server, `sudo certbot certificates`
     lists its current domains; repeat **all** of them plus the new one:
     ```bash
     sudo certbot certonly --standalone --expand \
       -d nityasamagri.in -d www.nityasamagri.in -d adminns.in -d api.adminns.in \
       -d panditji.nityasamagri.in \
       --pre-hook  "docker stop nityasamagri_nginx" \
       --post-hook "docker start nityasamagri_nginx"
     ```
     Nginx stops for under a minute while this runs (all sites). Do it only
     after the first panditji.yml run has passed its Nginx config test;
   - add `panditji.nityasamagri.in` to Firebase → Authentication → Authorized domains;
   - add `https://panditji.nityasamagri.in` to the backend's `ALLOWED_ORIGINS`
     on the live server, or the browser blocks every call to `api.adminns.in`.
     (`http://localhost:3002` is already in the backend's default list.)
3. **Business rules come from the backend** (`PanditProgram` settings, changed
   by the Super Admin): approval 7 days after delivery, payouts on the 1st,
   ₹500 minimum, 2 working days to send, 5% starting rate, commission on every
   order of a referred customer. Screens show whatever the backend sends.
4. **WhatsApp notifications:** the choice is saved, but nothing is sent yet —
   the backend has no WhatsApp connection.
5. **Changing the mobile number** goes through support (email link), because
   it is the sign-in number and needs a backend OTP step first.
6. **Hindi** is on the sign-in and registration screens only; the rest of the portal is English.
7. **No tests** and no test runner, same as `apps/admin`.
8. **CSP allows `'unsafe-inline'` and `'unsafe-eval'`** in `script-src`,
   the same as `apps/admin` (needed by Firebase's reCAPTCHA as set up there).
9. **No shared package** — the fetch wrapper, theme values and formatting
   helpers are copies of the `apps/admin` ones.
10. **Registration: no terms / privacy pages yet.** The "I agree" box names the
    Pandit Partner terms and the privacy policy without links; put their
    addresses in `TERMS_URL` / `PRIVACY_URL` (`lib/register.ts`) once published.
11. **Registration: nobody is told about a new application.** The team sees it
    in the API list; there is no email or alert for it yet, and no message to
    the applicant when it is approved or declined (they find out by signing in
    or from the team's call).