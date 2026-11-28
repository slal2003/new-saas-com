# New SaaS — setup

Production canonical URL: `https://new-saas.appsai.eu` (set `NEXT_PUBLIC_APP_URL`
in the deployment environment). The local `.env.example` keeps
`http://localhost:3000` so auth redirects and metadata work in development.

## Open the app with no integrations

```bash
cp .env.example .env.local
npm install
npm run dev
```

An empty `.env.local` boots in development with demo auth, fixture data, and mock billing. The
demo banner names what is disabled. Demo mode is rejected in production by `npm run build` and by
the capabilities module.

To make demo mode explicit:

```bash
npm run dev:demo
```

## Convex

This repo pins `convex` and `@convex-dev/auth` v2. The generated types in `convex/_generated/` are
checked in so typecheck and build work before a deployment exists.

To initialize a local dev deployment (requires a Convex account/project record; this session did
not provision one):

```bash
npx convex dev --configure new --dev-deployment local
```

Then copy the deployment URL into `.env.local`:

```bash
NEXT_PUBLIC_CONVEX_URL=https://...
NEXT_PUBLIC_AUTH_MODE=real
NEXT_PUBLIC_DATA_MODE=convex
```

Convex Auth v2 needs no JWT/JWKS secrets. The app uses username + password.
`SITE_URL` is only used to build the Stripe redirects (see Billing).

## Billing

Stripe only, one-time **builder pass**: $3 for 3 project builds (the price and
limit live in `convex/lib/access.ts`). The home-page studio preview is free;
saving a project or downloading a ZIP requires a pass. The pass is enforced in
`convex/projects.ts` and `src/app/api/scaffold/route.ts`.

Set these on the **Convex deployment**, not only in `.env.local`:

```bash
npx convex env set STRIPE_SECRET_KEY sk_test_...
npx convex env set SITE_URL http://localhost:3000
```

Checkout Sessions are created by `convex/users.ts`. On return, `claimAccessPass`
fetches the session from Stripe and verifies `payment_status`, `status`, and
`client_reference_id` before granting the pass. No webhook is required in v0.
Without `STRIPE_SECRET_KEY`, checkout returns an explicit "not configured"
error and nothing is charged. Stripe test card `4242 4242 4242 4242` works in
test mode.

## Deploy — new-saas.appsai.eu

The repo ships a multi-stage `Dockerfile` (Next.js `output: "standalone"`) for
Dokploy, with Cloudflare DNS on the `appsai.eu` zone.

1. Create the Dokploy application from this repo, add the domain
   `new-saas.appsai.eu` (container port 3000, certificate type `letsencrypt`),
   and enable auto-deploy on `main`.
2. Cloudflare DNS on `appsai.eu`: add `new-saas` as a **proxied (orange)** A
   record to the deploy server. The `*.appsai.eu` wildcard origin certificate
   shadows one-level hosts, so a DNS-only record serves the Cloudflare Origin
   CA certificate, which browsers reject. Two-level hosts
   (`new-saas.cloud.cvx.appsai.eu`, `new-saas.site.cvx.appsai.eu`,
   `new-saas.dashboard.cvx.appsai.eu`) get Let's Encrypt certificates and can
   stay DNS-only.
3. Set the public values as **build args and runtime application env**:
   `NEXT_PUBLIC_APP_URL=https://new-saas.appsai.eu`,
   `NEXT_PUBLIC_CONVEX_URL=<deployment>`, `NEXT_PUBLIC_AUTH_MODE=real`,
   `NEXT_PUBLIC_DATA_MODE=convex`, `NEXT_PUBLIC_BILLING_MODE=stripe`,
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=...`.
   Build args alone do not reach the runner stage; the application env is the
   source of truth for SSR and middleware.
4. Set the Convex **deployment** env (the action sandbox does not inherit
   container env):
   `npx convex env set STRIPE_SECRET_KEY sk_live_...` and
   `npx convex env set SITE_URL https://new-saas.appsai.eu`.
5. The image copies `templates/` into the runner so `/api/scaffold` can render
   ZIPs at runtime.

The self-hosted Convex backend is deployed separately; use
`templates/v0/base/infra/convex/docker-compose.yml` as the verified reference.

## Infrastructure

Cloudflare, Dokploy, Dynadot, and self-hosted Convex are **plan-only** in v0. The UI shows the
provisioning sequence; no provider API is called. See `docs/03-infra.md` and the generated
`templates/v0/base/infra/convex/` stack.

## Verify

```bash
npm run typecheck
npm run test
npm run build
```

## Demo-mode guard

`scripts/check-production-env.mjs` fails a production build when any of these are set:

- `NEXT_PUBLIC_AUTH_MODE=demo`
- `NEXT_PUBLIC_DATA_MODE=fixtures`
- `NEXT_PUBLIC_BILLING_MODE=demo`

`resolveCapabilities` repeats the check at runtime for server-side production code.
