// tests/setup.ts
//
// Runs once before the test suite (see jest.config.js setupFiles). Sets
// the env vars env.ts requires so importing app code in tests doesn't
// exit(1) on missing config, and points MONGO_URI at a distinct test DB
// name so tests never touch dev/prod data if a real Mongo happens to be
// reachable at that host.

import { generateKeyPairSync } from "crypto";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/nityasamagri_test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_at_least_32_characters_long";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_at_least_32_characters";
process.env.REDIS_HOST = process.env.REDIS_HOST || "localhost";
process.env.REDIS_PORT = process.env.REDIS_PORT || "6379";
process.env.FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "test-project";
process.env.FIREBASE_CLIENT_EMAIL = process.env.FIREBASE_CLIENT_EMAIL || "test@test-project.iam.gserviceaccount.com";
process.env.FIREBASE_TENANT_WEBSITE = process.env.FIREBASE_TENANT_WEBSITE || "test-website";
process.env.FIREBASE_TENANT_PANDIT = process.env.FIREBASE_TENANT_PANDIT || "test-pandit";
process.env.FIREBASE_TENANT_ADMIN = process.env.FIREBASE_TENANT_ADMIN || "test-admin";
// firebase-admin checks that this is a real private key as soon as the app
// loads (src/config/firebase.ts), so a placeholder makes every test that
// imports app.ts fail before it runs. The GitHub workflow passes a throwaway
// key; anywhere else (a Codespace, a laptop) a fresh throwaway key is made
// here. It is never used to sign in to anything.
process.env.FIREBASE_PRIVATE_KEY =
  process.env.FIREBASE_PRIVATE_KEY ||
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  }).privateKey;

// razorpayService is a module-level singleton (see razorpay.service.ts)
// whose constructor throws if these are missing — and it gets pulled in
// transitively by every test that imports app.ts (via payment.routes.ts /
// integrations.routes.ts), even tests that never touch payments. Without
// these, the whole test file fails at import time, not at the specific
// assertion that needed Razorpay.
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "rzp_test_fake_key_id";
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "fake_test_secret";

// Encrypts Pandit bank and PAN numbers (utils/crypto.ts). A fixed test key,
// never used anywhere real.
process.env.PAYOUT_DATA_KEY = process.env.PAYOUT_DATA_KEY || "0123456789abcdef".repeat(4);