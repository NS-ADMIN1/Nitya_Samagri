# ─────────────────────────────────────────────────────────────────────────────
# apps/panditji_DashBoard/Dockerfile — Multi-stage Next.js production build
# Pandit Partner Portal. Same pattern as apps/admin/Dockerfile.
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: Base ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

# ── Stage 2: Install dependencies ────────────────────────────────────────────
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/panditji_DashBoard/package.json ./apps/panditji_DashBoard/package.json
RUN npm ci --workspace=apps/panditji_DashBoard --include-workspace-root --frozen-lockfile

# ── Stage 3: Development ──────────────────────────────────────────────────────
FROM base AS development
ENV NODE_ENV=development
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ── Stage 4: Build for production ────────────────────────────────────────────
FROM base AS builder
ENV NODE_ENV=production
# Disable Next.js telemetry
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Accept build args for public env vars
# (the Firebase values are needed for mobile-OTP sign-in; without them only
#  email sign-in works and the Mobile tab says it is not set up)
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_STORE_URL
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_TENANT_ID

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_STORE_URL=$NEXT_PUBLIC_STORE_URL
ENV NEXT_PUBLIC_FIREBASE_API_KEY=$NEXT_PUBLIC_FIREBASE_API_KEY
ENV NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ENV NEXT_PUBLIC_FIREBASE_PROJECT_ID=$NEXT_PUBLIC_FIREBASE_PROJECT_ID
ENV NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=$NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ENV NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=$NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ENV NEXT_PUBLIC_FIREBASE_APP_ID=$NEXT_PUBLIC_FIREBASE_APP_ID
ENV NEXT_PUBLIC_FIREBASE_TENANT_ID=$NEXT_PUBLIC_FIREBASE_TENANT_ID

RUN npx turbo run build --filter=./apps/panditji_DashBoard

# ── Stage 5: Production runner ────────────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN apk add --no-cache wget

# Create non-root user
RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 --ingroup nodejs nextjs

# Copy Next.js standalone output
# Requires: output: "standalone" in next.config.ts
# In a Turborepo workspace, the build runs from the repo root, so Next
# writes its output under apps/panditji_DashBoard/.next (not /app/.next), and the
# standalone bundle itself nests the app one level deeper under
# .next/standalone/apps/panditji_DashBoard — flatten it back to /app.
COPY --from=builder --chown=nextjs:nodejs /app/apps/panditji_DashBoard/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/panditji_DashBoard/.next/static    ./apps/panditji_DashBoard/.next/static

# Static assets (brand logos, favicons). Standalone output does not include
# public/, so it is copied in explicitly — same as apps/web.
COPY --from=builder --chown=nextjs:nodejs /app/apps/panditji_DashBoard/public          ./apps/panditji_DashBoard/public

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:3000/ || exit 1

CMD ["node", "apps/panditji_DashBoard/server.js"]