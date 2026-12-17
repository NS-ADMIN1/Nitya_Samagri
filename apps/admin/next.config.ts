// apps/admin/next.config.ts
// Admin Panel — nityasamagri

import type { NextConfig } from "next";

const nextConfig: NextConfig = {

  output: "standalone",

  // ── Image domains ─────────────────────────────────────────────────────────
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "nityasamagri-media.s3.ap-south-1.amazonaws.com" },
      { protocol: "https", hostname: "nityasamagri-media.s3.amazonaws.com" },
      { protocol: "https", hostname: "d1234abcd.cloudfront.net" },
      { protocol: "https", hostname: "nityasamagri.com" },
    ],
    formats:         ["image/webp", "image/avif"],
    minimumCacheTTL: 3600,
  },

  // ── Env vars ──────────────────────────────────────────────────────────────
  env: {
    NEXT_PUBLIC_APP_NAME:  "nityasamagri Admin",
    NEXT_PUBLIC_APP_URL:   process.env.NEXT_PUBLIC_APP_URL  || "https://admin.nityasamagri.com",
    NEXT_PUBLIC_API_URL:   process.env.NEXT_PUBLIC_API_URL  || "http://localhost:4000/api/v1",
    NEXT_PUBLIC_WS_URL:    process.env.NEXT_PUBLIC_WS_URL   || "ws://localhost:4000/ws",
    // Help chat service (the Python chatbot in /chatbot). Production builds
    // default to the live address, so the Dockerfile and workflows need no
    // new build arg; set NEXT_PUBLIC_CHAT_URL to point somewhere else.
    NEXT_PUBLIC_CHAT_URL:  process.env.NEXT_PUBLIC_CHAT_URL
                           || (process.env.NODE_ENV === "production" ? "https://chat.nityasamagri.in" : "http://localhost:5000"),
    // Firebase web config for staff mobile-OTP sign-in (lib/firebase.ts).
    // Same Firebase project as the storefront and the backend.
    NEXT_PUBLIC_FIREBASE_API_KEY:             process.env.NEXT_PUBLIC_FIREBASE_API_KEY             || "",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:         process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN         || "",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID          || "",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET      || "",
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
    NEXT_PUBLIC_FIREBASE_APP_ID:              process.env.NEXT_PUBLIC_FIREBASE_APP_ID              || "",
    // Identity Platform tenant this app signs people in to (lib/firebase.ts).
    NEXT_PUBLIC_FIREBASE_TENANT_ID:           process.env.NEXT_PUBLIC_FIREBASE_TENANT_ID           || "",
  },

  // ── Strict security — admin must not be iframe-able ───────────────────────
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options",       value: "DENY" },           // stricter than SAMEORIGIN
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-XSS-Protection",       value: "1; mode=block" },
          { key: "Referrer-Policy",        value: "no-referrer" },
          {
            key:   "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // Firebase mobile OTP (lib/firebase.ts) needs Google's reCAPTCHA
              // script + frame and Firebase Auth's servers.
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com https://www.gstatic.com https://apis.google.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              "img-src 'self' data: blob: https:",
              "connect-src 'self' https://api.adminns.in wss://api.adminns.in https://chat.nityasamagri.in https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com",
              "frame-src https://www.google.com https://*.firebaseapp.com",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          // Prevent admin panel being cached by CDN / proxies
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate" },
          { key: "Pragma",        value: "no-cache" },
        ],
      },
      // Static assets can be cached
      {
        source: "/_next/static/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },

  // ── Redirect root → login (RequireAuth forwards authed users to /dashboard) ─
  async redirects() {
    return [
      { source: "/", destination: "/login", permanent: false },
    ];
  },

  compiler: {
    removeConsole: process.env.NODE_ENV === "production"
      ? { exclude: ["error", "warn"] }
      : false,
  },

  experimental: {
    optimizePackageImports: ["recharts", "date-fns"],
  },

  typescript:      { ignoreBuildErrors: false },
  poweredByHeader: false,
};

export default nextConfig;