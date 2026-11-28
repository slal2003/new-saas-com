# new-saas tool — production image (Dokploy, new-saas.appsai.eu).
#
# NEXT_PUBLIC_* values are baked into the client bundle at build time and read
# by server code at runtime. Set them as build args AND as runtime application
# env on the platform. Convex function secrets are deployment env vars
# (`npx convex env set`), not container env.
FROM node:22-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The tool has no public/ assets; the runner copy still needs the directory.
RUN mkdir -p public
ARG NEXT_PUBLIC_APP_URL=https://new-saas.appsai.eu
ARG NEXT_PUBLIC_CONVEX_URL
ARG NEXT_PUBLIC_AUTH_MODE=real
ARG NEXT_PUBLIC_DATA_MODE=convex
ARG NEXT_PUBLIC_BILLING_MODE=stripe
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
ARG NEXT_PUBLIC_APP_URL=https://new-saas.appsai.eu
ARG NEXT_PUBLIC_CONVEX_URL
ARG NEXT_PUBLIC_AUTH_MODE=real
ARG NEXT_PUBLIC_DATA_MODE=convex
ARG NEXT_PUBLIC_BILLING_MODE=stripe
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
# The scaffold route reads templates from disk at runtime (process.cwd()).
COPY --from=builder --chown=nextjs:nodejs /app/templates ./templates
USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
