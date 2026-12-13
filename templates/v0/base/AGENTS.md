# Agent guidance — {{project.name}}

This project is a new-saas base. Extend it with modules; do not fork the
template.

## Rules

- Read `SETUP.md` and the Convex generated guidance before changing auth or
  schema.
- Convex is the only public ingress. Frontend code talks to Convex only.
- Keep `project.yaml` valid and pin `templateVersion`.
- Never put secrets in specs, logs, or client payloads. Reference env var names.
- Demo mode is explicit, visibly banner-marked, and rejected in production.
- Validate inputs at boundaries.
- Generated projects must pass `npm run verify`.
- Convex function secrets are deployment env vars: declare them in
  `convex/convex.config.ts` with `defineApp({ env: { ... } })` and set them with
  `npx convex env set NAME value`. The action sandbox does not inherit container
  env, so never read `process.env` inside Convex functions; use the generated
  `env` binding.
- Annotate explicit return types on Convex action handlers and helpers that call
  `ctx.runMutation`/`ctx.runQuery`/`ctx.runAction`. `npx convex deploy`
  typechecks stricter than `next build` and otherwise fails with TS7022/7023
  (circular type inference).
- Opt-in modules (for example `features.ai`) live in `src/features/<module>/`
  plus `convex/<module>.ts`. Provider/model/key-mode configuration belongs in
  Convex deployment env, never in `project.yaml`, the client bundle, or logs.
  BYOK keys stay in the browser and are sent per request.

## Conventions

- TypeScript strict; `src/` layout.
- Tailwind v4 + shadcn/ui; theme tokens live in `src/app/theme.css`.
- Auth: Convex Auth v2 for individuals and very small businesses; Clerk only if
  the audience changes to business/SSO.
- Payments: Stripe only.
- Do not commit unless asked.
