# Multi-stage build for the generated Next.js app.
#
# Env rules (see SETUP.md, "Where env values live"):
# - NEXT_PUBLIC_* values are baked into the client bundle at BUILD time and are
#   also read by server components/middleware at RUNTIME. The platform must set
#   them as runtime env too; build args alone are not enough.
# - Values used inside Convex functions are Convex DEPLOYMENT env vars
#   (npx convex env set), not container env.
FROM node:22-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The base ships no public/ assets; the runner stage still needs the directory.
RUN mkdir -p public
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_CONVEX_URL
ARG NEXT_PUBLIC_AUTH_MODE=real
ARG NEXT_PUBLIC_DATA_MODE=convex
ARG NEXT_PUBLIC_BILLING_MODE
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_CONVEX_URL=$NEXT_PUBLIC_CONVEX_URL
ENV NEXT_PUBLIC_AUTH_MODE=$NEXT_PUBLIC_AUTH_MODE
ENV NEXT_PUBLIC_DATA_MODE=$NEXT_PUBLIC_DATA_MODE
ENV NEXT_PUBLIC_BILLING_MODE=$NEXT_PUBLIC_BILLING_MODE
ENV NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
# Re-declare and forward the public vars so a build-arg-only deploy still has
# them at runtime. Set them in the platform application env as well.
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_CONVEX_URL
ARG NEXT_PUBLIC_AUTH_MODE=real
ARG NEXT_PUBLIC_DATA_MODE=convex
ARG NEXT_PUBLIC_BILLING_MODE
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_CONVEX_URL=$NEXT_PUBLIC_CONVEX_URL
ENV NEXT_PUBLIC_AUTH_MODE=$NEXT_PUBLIC_AUTH_MODE
ENV NEXT_PUBLIC_DATA_MODE=$NEXT_PUBLIC_DATA_MODE
ENV NEXT_PUBLIC_BILLING_MODE=$NEXT_PUBLIC_BILLING_MODE
ENV NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
