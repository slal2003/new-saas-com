# AI module

Opt-in module included when `features.ai.provider` is not `none`.

One OpenAI-compatible code path serves both providers:

- **Customers:** `provider: openrouter`, `keys: byok`. Each user pastes an
  OpenRouter key in AI settings. The key is stored in `localStorage` and sent
  per request to the Convex proxy; it is never persisted or logged.
- **Owner:** `provider: moat`, `keys: server`. The Convex deployment holds
  `COMMANDCODE_API_KEY`; the browser never sees it.

## Deployment configuration

These are Convex deployment env vars, not container env vars:

```bash
npx convex env set AI_PROVIDER openrouter   # or moat
npx convex env set AI_KEY_MODE byok         # or server
npx convex env set OPENROUTER_API_KEY sk-or-...   # server mode only
npx convex env set COMMANDCODE_API_KEY ...        # server mode only
```

`convex/ai.ts` reads them through the generated `env` binding. `config` is a
public query that returns only `{ provider, keyMode, baseUrl }`.

## Moat gotchas

- `https://api.commandcode.ai/inference/v1` requires a **Moat membership**.
- `https://api.commandcode.ai/provider/v1` accepts **any Command Code API
  key**. If you do not have Moat access, set
  `COMMANDCODE_BASE_URL=https://api.commandcode.ai/provider/v1`.
- Model ids differ per provider; do not reuse an OpenRouter id on Moat.

## What ships

- `convex/ai.ts` — `config` query, `chat` and `listModels` actions. Requires a
  signed-in user; validates the provider and key mode on the server.
- `src/features/ai/use-ai.ts` — `useAiConfig()` and `useAiChat()` hooks.
- `src/features/ai/settings-card.tsx` — key/model form (BYOK) or a
  deployment-key notice (server). Mounted at `/dashboard/settings`.
- `src/features/ai/byok.ts` — per-provider localStorage helpers.
- `src/features/ai/providers.ts` — provider labels and policy notes.

## Rate limiting

The module does not ship a limiter. Before opening a BYOK or server-key
endpoint to real traffic, add a per-user limit (`@convex-dev/rate-limiter`) in
`convex/ai.ts` so one account cannot drain a deployment key.

## Convex-only

The hooks and settings card need a Convex client. In fixtures/demo mode,
render AI surfaces behind `getCapabilities().data.mode === "convex"`.
