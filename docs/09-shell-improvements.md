# Shell improvements — ideas from FilmCaption.com (first real app built on v0.1.1)

Context: `filmcaption-com` is the first non-trivial app generated from new-saas 0.1.1
and exercised end-to-end against its idea spec (`.docs/ideas.md`). It is a
subtitle-translation SaaS with BYOK OpenRouter, chunked LLM translation, validation,
and subscription tiers. The gaps it hit are listed below, ordered by how many future
apps would benefit. Full mapping in `filmcaption-com/.docs/shell-requirements.md`.

## Status — template v0.2.0 (2026-12-11)

Shipped:

- **Feature-module registry** (`src/lib/spec/modules.ts`): one descriptor per
  opt-in module controls gated paths, plan modules, env vars, and warnings.
  `plan.ts`, `render.ts`, YAML, and the intake form consume it, so a new
  feature no longer needs parallel edits in five files.
- **Renderer conditionals** (`// {{#if:<module>}}`) for always-shipped files
  such as `convex/_generated/api.d.ts` and the dashboard nav.
- **AI module (#4/#5, partial)**: one OpenAI-compatible Convex proxy
  (`chat`, `listModels`, `config`) with `openrouter | moat` and
  `byok | server` selected in the setup form. Customer default is OpenRouter
  BYOK; the owner uses CommandCode Moat with a deployment key. The key is
  never stored server-side in BYOK mode and never returned to the client in
  server mode. `convex-test`, rate limiting, and streaming are still open.

Next up, unchanged: subscription billing (#1/#11), uploads (#2), jobs (#3),
rate limiting (#7), Convex function tests (#10).

Rollout note: the owner will be the only user for ~3 months, then a Multica
agent, then customers. Before the agent phase, add authenticated service
tokens for non-browser clients (`apiTokens` table + a Convex auth path) and
rate limiting on `convex/ai.ts`; before the customer phase, revisit the
OpenRouter-only BYOK policy and the free-tier counters.

## 1. Subscription billing (highest impact)

The generated template ships **no** Stripe code: `src/app/pricing/page.tsx` is
static and its buttons are disabled. (The tool's own one-time builder pass in
`convex/users.ts` is separate and is not generated into projects.) Most SaaS
need recurring subscriptions, plan tiers, a free tier, usage limits, Stripe
webhooks, and a customer portal. FilmCaption needs $5-10/mo + free tier + a
higher tier.

- Add `payments: stripe-subscription` (or a `plans[]` array in `project.yaml`).
- Implement Stripe Checkout (subscription mode), webhooks with signature
  verification + idempotency, Customer Portal, and plan gating helpers.
- Add a usage/entitlement helper (`canUse(feature, user)`) and a free-tier counter.
- Declare `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*` in `convex/convex.config.ts`.

## 2. Generic file upload & storage helper

No upload helper, metadata table, size/type validation, or signed download exists.
Convex `_storage` is available but undocumented in the template.

- Add `src/lib/upload.ts` + `convex/files.ts`: `generateUploadUrl`, `recordFile`,
  `getFileUrl`, `deleteFile`, with a `files` table (ownerId, name, size, type,
  storageId, createdAt).
- Add a `<FileUpload>` component with progress and type/size guards.
- Document Convex storage limits and the "audio/video later" pattern.

## 3. Generic job queue / worker pattern

Convex actions time out; long-running work (translation, ingestion, exports) needs
scheduling, progress, retry, cancellation. Shell has `scaffoldJobs`/`provisionJobs`
state machines as a pattern but no reusable runner.

- Add a generic `jobs` table (ownerId, type, status, progress, payload, result,
  error, createdAt, updatedAt) + `convex/jobs.ts` (enqueue, claim, updateProgress,
  complete, fail, cancel) and a worker action pattern.
- Document the "chain actions / use crons for long work" convention.

## 4. Real encrypted secret storage (BYOK)

`integrations` is a placeholder with no encryption. Needed for BYOK keys
(FilmCaption's OpenRouter key) and any integration token.

- Implement AES-GCM (or libsodium) encryption with a deployment key declared in
  `convex/convex.config.ts` (`SECRET_ENCRYPTION_KEY`).
- Add `convex/secrets.ts`: `setSecret`, `getSecret` (server-only, never returned
  to client), `deleteSecret`, `hasSecret`.
- Document the BYOK pattern: client-side key (localStorage) vs server-side encrypted.

## 5. LLM / AI module (BYOK-friendly)

No OpenRouter/OpenAI/Anthropic client, streaming helper, model list cache, or cost
estimator. Rebuilt per project today.

- Optional feature flag `ai: openrouter | moat | openai | anthropic | none`.
  Provider should be switchable at runtime: OpenRouter (https://openrouter.ai/api/v1)
  and CommandCode Moat (https://api.commandcode.ai/inference/v1) are both
  OpenAI-compatible chat-completion APIs, so switching is a base-URL + API-key +
  model-ID config change, not a code fork. Default to Moat (cheaper, zero router fee).
- Add `src/lib/ai/client.ts` (fetch wrapper, BYOK key injection), `convex/ai.ts`
  (server-side proxy action with rate limiting), streaming helper (SSE), and a
  model-list cache table + cron refresh.

## 6. Cron / scheduled task convention

Convex crons are supported but the shell has no example or convention; needed for
model list refresh and periodic jobs.

- Add `convex/crons.ts` example and document the pattern in AGENTS.md.

## 7. Rate limiting helper

No per-user/IP limiter on expensive endpoints (LLM proxy, uploads). Needed for
BYOK abuse protection.

- Add a lightweight token-bucket or fixed-window limiter in `convex/lib/rateLimit.ts`
  backed by a `rateLimits` table, with a `checkRateLimit(ctx, key, limit, window)` helper.

## 8. Streaming responses (SSE)

No helper for streaming LLM output to the client.

- Add a Next.js route handler pattern + client hook for SSE, with abort support.

## 9. Multi-tenancy / teams / orgs (optional feature flag)

No org model, memberships, roles, invitations. FilmCaption higher tier wants team
sharing.

- Optional `teams` feature: `organizations`, `memberships` tables, role checks,
  invitation flow. Gate behind `features.teams`.

## 10. Convex function tests

vitest covers frontend only; no `convex-test` setup. Quality gap.

- Add `convex-test` to devDeps, an example test for a query/mutation, and a
  `test:convex` script.

## 11. Webhook handling pattern

Stripe webhooks (and generic webhooks) need signature verification + idempotency.

- Add `convex/http.ts` webhook route example with signature check and an
  `idempotencyKeys` table.

## 12. Feature flags in project.yaml

Extend the spec schema + plan + renderer to support the above as opt-in flags:
`ai`, `uploads`, `jobs`, `teams`, `i18n`, `streaming`. Keep defaults off to keep
the base minimal.

## 13. Ship `structure: complex` (FastAPI service)

Still blocked in v0. Resolve rendering + the advanced backend scaffold (shared
secret, ownership boundary).

## 14. Ship Clerk auth path

Resolves in plan but no template. Needed for B2B/SSO audiences.

## 15. Open items from dogfooding (07-dogfooding-findings.md)

- Bundle-grep CI check for `NEXT_PUBLIC_*` inlining.
- `scripts/push-repo.py` utility for API-only repo bootstrap.

## 16. Other small ideas

- Runtime `/health` that checks Convex connectivity (not just HTTP).
- Seed/demo data generator (faker-based) instead of hand-written fixtures.
- Document the BYOK pattern prominently (client vs server key).
- i18n scaffold (next-intl) as optional feature.

## Priority order (suggested)

1. Subscription billing (1, 11) — blocks most monetized apps.
2. File upload (2) — blocks document/media apps.
3. Job queue (3) — blocks AI/long-running apps.
4. Encrypted secrets + LLM module (4, 5) — blocks BYOK AI apps.
5. Rate limiting + streaming (7, 8) — supports AI apps.
6. Cron convention (6) — supports periodic work.
7. Teams (9) — supports collaboration tiers.
8. Convex tests (10) — quality.
9. Complex structure + Clerk (13, 14) — deferred milestones.
10. Dogfooding open items (15) — CI/ergonomics.