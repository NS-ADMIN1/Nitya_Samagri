# GitHub Actions secrets

Settings → Secrets and variables → Actions → New repository secret.

## Firebase phone OTP (Identity Platform multi-tenancy)

Customers, Pandits and staff sign in to separate Identity Platform tenants of
the same Firebase project. The web config is shared; each site gets its own
tenant id.

| Secret | Used by | Value |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | `frontend.yml`, `panditji.yml`, `admin.yml` | Firebase console → Project settings → Your apps (web config) |
| `WEB_FIREBASE_TENANT_ID` | `frontend.yml` (storefront) | `Website-5c19j` |
| `PANDIT_FIREBASE_TENANT_ID` | `panditji.yml` (Pandit Dashboard) | `Pandit-ye501` |
| `ADMIN_FIREBASE_TENANT_ID` | `admin.yml` (admin panel, Super Admins too) | `Admin-4gpl1` |

The tenant ids are baked into each site at build time, so a site must be
rebuilt after its secret changes.

The backend reads its Firebase settings from `backend/.env` on the server,
not from GitHub secrets: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`,
`FIREBASE_PRIVATE_KEY`, `FIREBASE_TENANT_WEBSITE`, `FIREBASE_TENANT_PANDIT`,
`FIREBASE_TENANT_ADMIN` and `FIREBASE_ACCEPT_PROJECT_TOKENS` (see
`backend/env.example`). Check them with Actions → "Manual · Firebase".
