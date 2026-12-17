// src/config/env.ts
//
// Central env loader/validator. Every other config file (database, redis,
// firebase) and the integrations (razorpay, mail, etc.) read from here
// instead of touching process.env directly, so a missing var fails fast
// at boot instead of crashing deep inside a request handler.

import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.string().default("info"),

  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://localhost:3001,http://localhost:3002")
    .transform((s) => s.split(",").map((o) => o.trim())),

  // How many reverse proxies sit in front of the API (Nginx = 1). Express
  // needs this to read the visitor's real IP from X-Forwarded-For — without
  // it every request looks like it comes from the proxy, and the rate
  // limiter treats all visitors as one.
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),

  // Requests allowed per IP per 15 minutes across the whole API.
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(1000),

  // Lets an outside monitor read the deep health check
  // (GET /api/v1/system/health) by sending this value in the X-Health-Token
  // header. Leave it unset and only staff and the server itself can read it.
  // A value shorter than 24 characters is ignored (see health.rules.ts) —
  // it is not rejected here, so a typo in it can never stop the API starting.
  HEALTH_CHECK_TOKEN: z.string().optional(),

  // An online-payment order that is still unpaid after this many minutes is
  // cancelled automatically and its stock and coupon are released.
  UNPAID_ORDER_MINUTES: z.coerce.number().int().min(5).default(30),

  // MongoDB (was DATABASE_URL/Postgres)
  MONGO_URI: z.string().min(1, "MONGO_URI is required"),

  // Redis
  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),

  // JWT
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 chars"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 chars"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),

  // Razorpay
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_ACCOUNT_NUMBER: z.string().optional(),

  // Eshopbox (replaces Shiprocket)
  ESHOPBOX_API_TOKEN: z.string().optional(),
  ESHOPBOX_EXTERNAL_CHANNEL_ID: z.string().optional(),
  ESHOPBOX_WEBHOOK_SECRET: z.string().optional(),

  // Email — Nodemailer over Gmail/Google Workspace SMTP (not SendGrid).
  // GMAIL_APP_PASSWORD must be a Google App Password, not the account's
  // real password — see .env.example for how to generate one.
  GMAIL_USER: z.string().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),

  // WhatsApp Business API
  WHATSAPP_API_URL: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_ID: z.string().optional(),

  // AWS S3 (media uploads)
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
  // Address customers load photos from — a CloudFront domain in front of
  // the bucket, e.g. https://media.nityasamagri.in. Leave empty to use the
  // bucket's own address.
  MEDIA_BASE_URL: z.string().url().optional().or(z.literal("")),

  // Pandit partner programme.
  // The storefront a Pandit's QR code and link open (https://nityasamagri.in/r/NSP1042).
  STORE_URL: z.string().url().default("https://nityasamagri.in"),
  // The Pandit Dashboard, for links in emails sent to Pandits.
  PANDIT_APP_URL: z.string().url().default("https://panditji.nityasamagri.in"),
  // This API's own public address, for links in emails that open an API
  // route directly (a Pandit confirming a new email address).
  API_PUBLIC_URL: z.string().url().default("https://api.adminns.in"),
  // 64 hex characters (32 bytes) that encrypt Pandit bank account and PAN
  // numbers. Without it the API still runs, but those numbers can't be saved.
  // Never change it once numbers are saved — they could no longer be read.
  // Generate one with:
  //   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  PAYOUT_DATA_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "PAYOUT_DATA_KEY must be 64 hex characters")
    .optional()
    .or(z.literal("").transform(() => undefined)),

  // Firebase — phone OTP auth (Firebase sends the SMS client-side; backend
  // verifies the returned ID token via Admin SDK) + optional push notifications.
  // Required in production since auth.routes.ts's OTP flow depends on it.
  FIREBASE_PROJECT_ID: z.string().min(1, "FIREBASE_PROJECT_ID is required for OTP auth"),
  FIREBASE_CLIENT_EMAIL: z.string().min(1, "FIREBASE_CLIENT_EMAIL is required for OTP auth"),
  FIREBASE_PRIVATE_KEY: z.string().min(1, "FIREBASE_PRIVATE_KEY is required for OTP auth"),

  // Identity Platform tenants (Firebase console → Identity Platform →
  // Tenants). Each sign-in route accepts a phone-OTP token only from its own
  // tenant, so a customer's token can never open the admin panel:
  //   WEBSITE — customers on the storefront (apps/web) — e.g. Website-5c19j
  //   PANDIT  — Pandit Dashboard sign-in + registration form — e.g. Pandit-ye501
  //   ADMIN   — every staff member on the admin panel, Super Admins too
  //             (the role comes from User.role, not Firebase) — e.g. Admin-4gpl1
  FIREBASE_TENANT_WEBSITE: z.string().min(1, "FIREBASE_TENANT_WEBSITE is required for OTP auth"),
  FIREBASE_TENANT_PANDIT: z.string().min(1, "FIREBASE_TENANT_PANDIT is required for OTP auth"),
  FIREBASE_TENANT_ADMIN: z.string().min(1, "FIREBASE_TENANT_ADMIN is required for OTP auth"),
  // Changeover only: "true" also accepts tokens from the old project-level
  // user list (no tenant), so logins keep working while the three websites
  // are redeployed with their tenant. Set back to "false" once they are.
  FIREBASE_ACCEPT_PROJECT_TOKENS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    // eslint-disable-next-line no-console
    console.error("❌ Invalid environment configuration:");
    for (const issue of parsed.error.issues) {
      // eslint-disable-next-line no-console
      console.error(`   ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
export type { Env };