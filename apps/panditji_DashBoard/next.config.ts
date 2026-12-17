// apps/panditji_DashBoard/next.config.ts
// Pandit Partner Portal — Nitya Samagri
// Same set-up as apps/admin: standalone build, strict security headers,
// nothing cached by proxies (this portal shows money and bank details).

import type { NextConfig } from "next";

const nextConfig: NextConfig = {

  output: "standalone",

  // ── Images (profile photos come from the media bucket) ───────────────────
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "nityasamagri-media.s3.ap-south-1.amazonaws.com" },
      { protocol: "https", hostname: "nityasamagri-media.s3.amazonaws.com" },
    ],
    formats:         ["image/webp", "image/avif"],
    minimumCacheTTL: 3600,
  },

  // ── Env vars ──────────────────────────────────────────────────────────────
  env: {
    NEXT_PUBLIC_APP_NAME: "Nitya Samagri Pandit Portal",
    // Live address: https://panditji.nityasamagri.in (not panditji.adminns.in).
    NEXT_PUBLIC_APP_URL:  process.env.NEXT_PUBLIC_APP_URL
                          || (process.env.NODE_ENV === "production" ? "https://panditji.nityasamagri.in" : "http://localhost:3002"),
    NEXT_PUBLIC_API_URL:  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1",
    // Storefront address used in referral links and the QR code text.
    NEXT_PUBLIC_STORE_URL: process.env.NEXT_PUBLIC_STORE_URL || "https://nityasamagri.in",
    // Firebase web config for Pandit mobile-OTP sign-in (lib/firebase.ts).
    // Same Firebase project as the storefront, the admin panel and the backend.
    NEXT_PUBLIC_FIREBASE_API_KEY:             process.env.NEXT_PUBLIC_FIREBASE_API_KEY             || "",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:         process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN         || "",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID          || "",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET      || "",
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
    NEXT_PUBLIC_FIREBASE_APP_ID:              process.env.NEXT_PUBLIC_FIREBASE_APP_ID              || "",
    // Identity Platform tenant this app signs people in to (lib/firebase.ts).
    NEXT_PUBLIC_FIREBASE_TENANT_ID:           process.env.NEXT_PUBLIC_FIREBASE_TENANT_ID           || "",
  },

  // ── Security headers — the portal must not be framed or cached ────────────
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options",        value: "DENY" },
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
              "connect-src 'self' http://localhost:4000 https://api.adminns.in https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com",
              "frame-src https://www.google.com https://*.firebaseapp.com",
              "frame-ancestors 'none'",
            ].join("; "),
          },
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

  // ── Root → login (RequireAuth sends signed-in Pandits on to /dashboard) ───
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

  typescript:      { ignoreBuildErrors: false },
  poweredByHeader: false,
};

export default nextConfig;
