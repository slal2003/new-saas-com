# Self-hosted Convex

This stack is copied into the project when `deploy.convex: self-hosted`. It
matches a production deployment verified live on Dokploy (2026-11-27).

## What the stack contains

- `postgres:16-alpine` — Convex's own database.
- `ghcr.io/convex/convex-backend:latest` — the backend (3210) and HTTP actions
  site (3211).
- `ghcr.io/convex/convex-dashboard:latest` — the dashboard (6791).

The old `ghcr.io/get-convex/*` namespace is private; anonymous pulls fail. Use
`ghcr.io/convex/*`.

## Before production

1. `INSTANCE_SECRET` must be **exactly 32 bytes**:
   `openssl rand -hex 32`. A 24-byte value fails with
   "Hex-decoded key was 24 bytes, not 32".
2. `POSTGRES_URL` (not `DATABASE_URL`) has **no database name in the path**:
   `postgres://convex:<password>@postgres:5432?sslmode=disable`.
   Keep `POSTGRES_DB` equal to `INSTANCE_NAME` **with hyphens replaced by
   underscores** — the backend connects to the database named after the
   instance (`new-saas` → `new_saas`), and the compose default already matches
   so Postgres creates it.
3. `DO_NOT_REQUIRE_SSL=TRUE` + `?sslmode=disable` for the compose postgres.
4. Keep `INSTANCE_SECRET`, `POSTGRES_PASSWORD`, and `POSTGRES_URL` in Dokploy's
   compose environment. Never commit them.
5. Put Traefik/TLS in front of the backend and dashboard (`expose`, not
   `ports`). Dokploy injects the labels when the domain is created; add them
   explicitly on older Traefik instances that predate the
   `websecure.tls.certresolver` default. See the commented block in
   `docker-compose.yml`.

## Function secrets live elsewhere

The Convex **action sandbox does not inherit container env vars**
(`Object.keys(process.env)` is empty inside actions). Do not put tokens here.

1. Declare them in `convex/convex.config.ts` with
   `defineApp({ env: { ... } })` and validators.
2. Set the values on the deployment:
   `npx convex env set STRIPE_SECRET_KEY sk_...`
3. Read them through the generated `env` binding
   (`import { env } from "./_generated/server"`), not `process.env`.

## Local check

```bash
INSTANCE_SECRET=$(openssl rand -hex 32) \
POSTGRES_PASSWORD=<random> \
POSTGRES_URL=postgres://convex:<password>@postgres:5432?sslmode=disable \
docker compose up -d
```

Then point the app at the deployment:

```bash
NEXT_PUBLIC_CONVEX_URL=http://localhost:3210
```

`npx convex dev` remains the normal local development path; this compose stack
is for production parity and Dokploy.

## Backups and restore

- Back up the `data` (Convex) and `pgdata` (Postgres) volumes.
- Run a restore drill before handoff: restore into a scratch stack, run the
  Convex health query, and confirm auth can sign in.
- Record the drill in the project runbook.

## Differences from Convex Cloud

- You operate upgrades, storage, and backups.
- Managed observability and some platform integrations are not available.
- Auth still runs inside the deployment (Convex Auth v2); no external auth
  service is required.
