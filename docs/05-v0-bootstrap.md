# v0 bootstrap — what shipped

Production domain: `new-saas.appsai.eu` (repo: `new-saas-com`; the canonical
domain moved off `new-saas.com`, which the owner does not control).

## Delivered

### App

- Next.js App Router, TypeScript strict, `src/` layout.
- Tailwind CSS v4 + shadcn/ui primitives. Theme tokens are copied verbatim from
  `docs/reference/theme/index.css` into `src/app/theme.css`; `globals.css` only
  imports it, so a tweakcn regeneration is a drop-in swap.
- Landing, pricing, setup, sign-in, intake, and dashboard pages.
- Capability module (`src/lib/capabilities.ts`) resolves auth/data/billing modes
  once; providers are never initialized when their capability is missing.

### Convex

- `convex/schema.ts`: `users`, `projects`, `specs`, `templates`, `scaffoldJobs`,
  `accessPasses`, `integrations`, `provisionJobs`, `auditEvents` (the
  architecture also lists `provisionJobs`; it is included).
- User-scoped queries/mutations and audit events.
- Integrations store only encrypted references and return safe metadata.
- Convex Auth v2 with username + password, no external auth service and no
  auth secrets.

### Intake and generation

- One zod schema (`src/lib/spec/schema.ts`) used by the form, the YAML editor,
  the API route, the plan resolver, and the renderer.
- `resolveProjectPlan` returns auth, payments, modules, env var names,
  directories, and stubbed infra steps.
- `renderScaffold` walks `templates/v0/base`, applies a fixed substitution map,
  includes/excludes feature folders, and emits `project.yaml`, `.env.example`,
  `SETUP.md`, and `template.lock`.
- `template.lock` contains per-file SHA-256 hashes and a checksum. ZIP entries
  use a fixed timestamp, so the same spec + template yields the same bytes.

```mermaid
flowchart TD
    form["Intake form / YAML editor"] --> route["POST /api/scaffold"]
    route --> authGate{"auth.mode = real?"}
    authGate -->|no| secrets["demo / unconfigured: gate skipped"]
    authGate -->|yes| token["verify Convex auth token<br/>+ users.accessStatus"]
    token -->|no session| e401["401 UNAUTHENTICATED"]
    token -->|no unused slot| e402["402 PAYMENT_REQUIRED<br/>or PROJECT_LIMIT_REACHED"]
    token -->|verification failed| e503["503 ACCESS_CHECK_FAILED"]
    token -->|active pass| scan
    secrets --> scan["findSecretLikeKeys(spec)"]
    scan -->|secret-like key| e400a["400: reference env var names only"]
    scan -->|clean| zod["safeParseProjectSpec (zod)"]
    zod -->|invalid| e400b["400 + field issues"]
    zod -->|valid| plan["resolveProjectPlan(spec)"]
    plan --> renderable["assertRenderable(plan)<br/>complex is blocked in v0"]
    renderable --> walk["walk templates/v0/base"]
    walk --> include["include / exclude feature folders<br/>infra, blog, email, analytics"]
    include --> substitute["fixed {{token}} substitution map"]
    substitute --> emit["emit project.yaml, .env.example, SETUP.md"]
    emit --> lock["template.lock: per-file SHA-256 + checksum"]
    lock --> zip["buildScaffoldZip: fixed timestamp"]
    zip --> bytes["200 application/zip<br/>same spec + template ⇒ same bytes"]
```

### Demo and safety

- Empty env in development → demo auth, fixtures, mock billing, persistent
  banner.
- Missing config in production → `/setup`, not a crash.
- Explicit demo flags in production fail `npm run build` and throw in the
  capabilities module.
- Secrets are rejected at the schema boundary by strict objects and a
  secret-like key scan; plans carry env var names only.

```mermaid
flowchart TD
    boot["app boot: resolveCapabilities(process.env)"] --> flags{"explicit demo flag?<br/>AUTH_MODE=demo · DATA_MODE=fixtures ·<br/>BILLING_MODE=demo"}
    flags -->|invalid value| invalid["throw: must be one of the allowed modes"]
    flags -->|yes| prod{"NODE_ENV = production?"}
    prod -->|yes| buildFail["throw: demo is not allowed in production<br/>npm run build fails"]
    prod -->|no| demo["auth: demo · data: fixtures · billing: demo<br/>persistent banner via demoLabel()"]
    flags -->|no| infer["infer each mode from env"]
    infer --> configured{"Convex URL / Stripe key present?"}
    configured -->|yes| real["auth: real · data: convex · billing: stripe"]
    configured -->|"no (development)"| demo
    configured -->|"no (production)"| unconfigured["unconfigured modes + missing[] entries"]
    unconfigured --> setup["/setup lists the fix per setting, no crash"]
    real --> guard["providers are never initialized<br/>when their capability is missing"]
    demo --> guard
```

## Verified

- `npm run typecheck`
- `npm run test` (33 tests)
- `npm run build` (Next 16.4.6, Turbopack)
- `npm run dev` with no `.env.local`; all main routes return 200 and the browser
  confirms demo hydration/navigation.
- The generated `northstar-notes` scaffold installs, typechecks, tests, builds,
  and boots in demo mode in isolation.

## Stubbed / deferred

- `structure: complex` is resolved but blocked from rendering in v0.
- Clerk/B2B auth is resolved but not in the v0 template.
- Stripe Checkout and project gating are wired for the one-time builder pass.
  Portal, webhooks, subscriptions, and tax handling are still deferred.
- Provisioning jobs record plans and confirmations but execute nothing.
  Cloudflare, Dokploy, Dynadot, and Convex Cloud are never called. Stripe is
  called only by the builder-pass checkout and claim actions.
- Integration encryption helpers are not implemented; the schema and API surface
  are placeholders that never return secret material.

## Decisions to review

1. **Convex codegen without provisioning.** `convex/_generated/` is checked in
   by hand because `npx convex codegen` requires a deployment selection, and this
   session did not create a Convex project/deployment (no external resources).
   Run `npx convex dev --configure new --dev-deployment local` and then
   `npx convex codegen` to replace the stubs with real generated types.
2. **Empty-env development defaults to demo.** The docs call demo mode
   "explicit", while the phase gate requires an empty env to open. Resolution:
   empty env in development derives demo modes (banner-marked); production never
   derives demo and explicit demo flags are rejected. If you prefer a mandatory
   flag even in development, change `resolveCapabilities`.
3. **Simple-only rendering.** The product milestone mentions simple and complex;
   this session's instruction specified simple. The complex plan is still
   visible so the UI does not lie about support.
4. **ZIP from a Next route.** Docs allow a Convex action or a Next route. v0 uses
   a stateless Next route so demo mode works with no Convex deployment.
5. **Template size.** The extracted base covers the generic engine (app shell,
   auth, dashboard, theme, demo, Convex conventions, infra). Stripe and the
   advanced backend are interface stubs, not full implementations.
6. **Real auth path is wired, not exercised.** Convex Auth v2 SSR routes,
   cookies, and the proxy follow the v2 reference, but there is no live
   deployment in this session to run a real sign-in. Demo auth and the
   pre-deployment type/build checks are the verified paths.
