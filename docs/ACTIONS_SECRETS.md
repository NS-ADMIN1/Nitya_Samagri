# GitHub Actions secrets

Settings → Secrets and variables → Actions → New repository secret.

## Firebase phone OTP

The storefront, the Pandit Dashboard and the admin panel all use the same
Firebase project and its project-level user list (no tenants). Which portal a
person may enter is decided by the roles on their account in our backend.

| Secret | Used by | Value |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | `frontend.yml`, `panditji.yml`, `admin.yml` | Firebase console → Project settings → Your apps (web config) |

The web config is baked into each site at build time, so a site must be
rebuilt after its secret changes.

The old `WEB_FIREBASE_TENANT_ID`, `PANDIT_FIREBASE_TENANT_ID` and
`ADMIN_FIREBASE_TENANT_ID` secrets are no longer used and can be deleted.

The backend reads its Firebase settings from `backend/.env` on the server,
not from GitHub secrets: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`,
and `FIREBASE_PRIVATE_KEY` (see `backend/env.example`). Check them with Actions → "Manual · Firebase".