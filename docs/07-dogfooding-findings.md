# Dogfooding findings — hub-appsai-eu (first generated app, Nov 2026)

The hub (the studio's domain-portfolio control center) was generated from
`project.yaml` with `scripts/generate.mts`, deployed to production
(hub.appsai.eu, self-hosted Convex, Dokploy), and exercised end-to-end
(registrar syncs, MCP tools, crons). These are the inputs and fixes that
came out of it, for continuing work on new-saas.

> **Status 2026-11-28 — template v0.1.1:** the backports in §2, the version
> bump and billing decision in §1.2, and the regenerated SETUP/env docs are
> implemented. Remaining follow-ups: the bundle-grep CI check (§1.1) and the
> `push-repo.py` utility (§3).

## 1. Already fixed in this repo (committed)

Commit: "fix client env inlining + billing 'none' (template and tool); add
generate.mts CLI seed" (4 files: `templates/v0/base/src/lib/capabilities.ts`,
`templates/v0/base/src/app/setup/page.tsx`, `src/lib/capabilities.ts`,
`scripts/generate.mts`).

### 1.1 Client env inlining bug (critical)

**Symptom** (production only): `/sign-in` rendered "Auth is not configured
yet. This deployment has no auth backend" while the server-rendered
`/setup` page said `Auth: real`.

**Root cause**: `getCapabilities()` passed `process.env` to
`resolveCapabilities`, which reads keys via dynamic access (`env[key]`).
Next's compiler inlines only **literal** `process.env.NEXT_PUBLIC_*` member
expressions into client bundles; dynamic access reads `undefined` in the
browser. It works in dev (Next populates the browser `process.env` shim at
runtime) and on the server (real `process.env`), which is why it was never
caught — it fails only in hydrated production clients.

**Fix**: `getCapabilities()` builds the env object with literal member
expressions (`NEXT_PUBLIC_AUTH_MODE: process.env.NEXT_PUBLIC_AUTH_MODE`,
…) so the bundler inlines each value.

**Verification recipe** (keep as a test idea): build with env set
(`NEXT_PUBLIC_AUTH_MODE=real … npm run build`), then
`grep -rhoE 'NEXT_PUBLIC_AUTH_MODE:.?real' .next/static/chunks/*.js` must
match. Without the fix it matches nothing. Consider a CI check that greps
the built bundle for required NEXT_PUBLIC values.

### 1.2 Billing `none` mode

`BILLING_MODE` only accepted `stripe|demo`, and the production guard
rejects `demo` → every `payments: none` app showed a **"Blocking settings"**
card on `/setup` forever. Added `"none"` as a valid value (not blocking,
not demo) and `/setup` now hides the Stripe rows when billing is `none`.

**Resolved in v0.1.1**: `template.json` and `TEMPLATE_VERSION` were bumped to
`0.1.1`, and a `payments: none` spec now emits
`NEXT_PUBLIC_BILLING_MODE=none` in the generated `.env.example`/`SETUP.md`
(no Stripe vars). The version lives in one module (`src/lib/template.ts`).

## 2. Template issues found while dogfooding (fixed in v0.1.1)

### 2.1 Generated Dockerfile breaks without a `public/` dir

`COPY --from=builder /app/public ./public` fails when the project has no
public assets (hub error: `failed to compute cache key: "/app/public": not
found`). The template originally shipped **no** `Dockerfile` at all — the hub's
was hand-written — so there was nothing to patch upstream.
**Fixed:** `templates/v0/base/Dockerfile` now exists with
`RUN mkdir -p public` in the builder stage before `next build`, plus a
`.dockerignore`, and `next.config.ts` sets `output: "standalone"`.

### 2.2 Runtime env is not documented/staged for the runner

Docker `ARG`→`ENV` in the builder stage does **not** carry into the runner
stage of a multi-stage build. Server-rendered pages, middleware, and the
auth routes read `process.env` at RUNTIME — with only build args set, they
compute "unconfigured" and redirect to `/setup` (the hub hit this).
Options for the template:

- minimal: document that the deploy platform must set the `NEXT_PUBLIC_*`
  values as **runtime** env (Dokploy application env + `createEnvFile`
  covers both build `.env` and runtime container env);
- better: also declare `ARG`→`ENV` for the runner stage in the Dockerfile.

**Fixed:** the template Dockerfile does both — it re-declares and forwards every
`NEXT_PUBLIC_*` arg in the runner stage, and the generated `SETUP.md` states
that Dokploy application env is the source of truth for SSR/middleware.

### 2.3 `infra/convex/docker-compose.yml` is outdated (verified live)

The template's compose still reflects the old self-hosting setup. The hub's
corrected, production-verified version lives in
`hub-appsai-eu/infra/convex/docker-compose.yml`. **Fixed:** the template compose
now matches it (with the project slug substituted); key deltas:

- image namespace moved: `ghcr.io/get-convex/*` is now **private**
  (anonymous pulls denied) → use `ghcr.io/convex/convex-backend:latest`.
- `POSTGRES_URL`, not `DATABASE_URL`; **no database name in the URL path**;
  `?sslmode=disable` + `DO_NOT_REQUIRE_SSL=TRUE` for a plain compose
  postgres.
- the backend connects to a database named after `INSTANCE_NAME` **with
  hyphens replaced by underscores** (`hub` → `hub`; `new-saas` → `new_saas`).
  Set `POSTGRES_DB` to that underscored name so Postgres creates it at init.
  Verified live on the first new-saas deploy: a `new-saas` database produced
  `FATAL: database "new_saas" does not exist`, so the template now renders
  `POSTGRES_DB` from `{{project.slug_db}}`.
- `INSTANCE_SECRET` must be exactly **32 bytes** (`openssl rand -hex 32`;
  24 bytes fails with "Hex-decoded key was 24 bytes, not 32").
- `expose`, not `ports`, + Dokploy traefik labels for routing.

### 2.4 Generated SETUP.md should teach deployment env, not container env

**The self-hosted Convex action sandbox does not inherit container env
vars** (verified: `Object.keys(process.env)` is empty in actions). The
correct pattern — which the hub uses in production:

1. declare env vars in `convex/convex.config.ts` via `defineApp({ env: {…} })`
   with validators;
2. set values with `npx convex env set NAME value` (stored with the
   deployment; works for actions and http actions);
3. read them via the generated `env` binding (`import { env } from
   "./_generated/server"`), not `process.env`.

The template's SETUP.md and the generated `.env.example` should say this
explicitly; today they imply container/platform env, which silently fails.

**Fixed:** `buildSetupDoc`/`buildEnvExample` now split "app container (build +
runtime)" from "Convex deployment", document `defineApp({ env })` +
`npx convex env set` + the generated `env` binding, and the template
`convex/convex.config.ts` declares the optional deployment env it uses.

### 2.5 Minor: strict typecheck on `convex deploy`

`npx convex deploy` runs a stricter typecheck than `next build` and caught
circular type inference (TS7022/7023) in an action whose helper had no
explicit return type while referencing `internal.*` mutations. Convention
worth adding to the template's `AGENTS.md`: **annotate return types on
action handlers/helpers that call `ctx.runMutation/runQuery/runAction`**.

**Fixed:** the rule (and the deployment-env rule) is in
`templates/v0/base/AGENTS.md`.

### 2.6 Empty-string env vars crash auth module evaluation

Found while building the production image (2026-11-28). Docker/Compose and many
platforms define env vars as **empty strings** rather than leaving them unset.
`server-auth.ts`/`next-auth.ts` used
`process.env.NEXT_PUBLIC_CONVEX_URL ?? "https://placeholder.convex.cloud"`, so an
empty value passed through and `setupConvexAuthServer` threw
`Invalid deployment address: Must start with "https://" or "http://". Found "".`
at module evaluation — failing `next build` during page-data collection and
crashing the auth routes.

**Fixed:** use `||` so empty means unset (root app and template). The smoke test
now boots the image with no Convex URL, serves `/setup`, and renders a ZIP.

## 3. Generator/CLI inputs

- `scripts/generate.mts` (v1 CLI seed) is committed and battle-tested:
  `npx tsx scripts/generate.mts --spec project.yaml --out <dir> [--dry-run]
  [--json] [--force] [--skip README.md]`. Behaviors worth keeping when the
  real v1 CLI lands: existing files are kept unless `--force`; `--skip` for
  curated files; deterministic output verified by identical `template.lock`
  checksums across runs.
- Populating a fresh GitHub repo without `git push` (useful for CI): the
  git tree/blob APIs return **409 on an empty repo** — bootstrap the first
  commit via the contents API (`PUT /repos/…/contents/README.md`), then
  tree → commit → ref. A reusable script lives at
  `/private/var/folders/…/opencode/push-repo.py` (session temp — copy it
  into this repo if you want it).

## 4. v2 provisioning inputs (Dokploy API, learned deploying the hub)

For the provisioning milestone, the live-verified API flow:

- Auth: `x-api-key` header (NOT `Authorization: Bearer`), routes are
  **dot-notation** under `/api`: `project.create`, `compose.create`,
  `compose.saveEnvironment`, `compose.deploy`, `application.create`,
  `application.saveGithubProvider`, `application.saveBuildType`,
  `application.saveEnvironment`, `domain.create`, `application.redeploy`.
- Compose: `sourceType: "raw"` + `composeFile` content; env stored
  encrypted via `compose.saveEnvironment { createEnvFile: true }`; domains
  via `domain.create { composeId, serviceName, port, https, domainType:
  "compose" }` — Traefik labels are injected into the compose at deploy
  time by Dokploy.
- GitHub-backed applications: creating the app via API does **not clone**;
  the first clone happens on a push webhook. Bootstrap a new repo with one
  commit to trigger the first build.
- Traefik gotcha: on an instance whose Traefik predates the
  `websecure.http.tls.certResolver` default, docker/compose routers need
  explicit `…websecure.tls.certresolver=letsencrypt` labels or they serve
  a self-signed cert forever.

## 5. Suggested next actions in new-saas

1. ~~Backport the Dockerfile `mkdir -p public` fix (2.1).~~ Done in v0.1.1.
2. ~~Backport the corrected `infra/convex/docker-compose.yml` (2.3).~~ Done in
   v0.1.1.
3. ~~Rewrite the env sections of SETUP generation per 2.4 (deployment env +
   `defineApp` env schema + `npx convex env set`).~~ Done in v0.1.1.
4. ~~Decide the template version bump for the capabilities fix (1.1/1.2).~~
   Bumped to 0.1.1 with a single version source (`src/lib/template.ts`).
5. Add the bundle-grep verification (1.1) as a template test or CI step. Still
   open.
6. Consider a `scripts/push-repo.py` utility for API-only repo bootstrap. Still
   open.
A few notes on what's in there: sections 1–2 are the direct new-saas inputs (what the dogfooding proved about the generator and template — including three open template bugs I only fixed in the hub's copy), section 3 is the CLI seed you'll want for v1, and section 4 is a shortcut for your v2 provisioning milestone — everything I learned about the Dokploy API while deploying, verified live.