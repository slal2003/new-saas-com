import { ConvexError, v } from "convex/values";
import { action, env, query } from "./_generated/server";

/**
 * OpenAI-compatible providers. Keep the base URLs in sync with
 * `src/features/ai/providers.ts` notes.
 *
 * - OpenRouter: the customer path (per-user BYOK key).
 * - CommandCode Moat: the owner path (deployment key). `/inference/v1`
 *   requires a Moat membership; `/provider/v1` accepts any Command Code API
 *   key and can be set with COMMANDCODE_BASE_URL.
 */
const PROVIDERS = {
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
  },
  moat: {
    baseUrl: "https://api.commandcode.ai/inference/v1",
  },
} as const;

type Provider = keyof typeof PROVIDERS;
type KeyMode = "byok" | "server";

function providerFromEnv(): Provider {
  const value = (env.AI_PROVIDER ?? "openrouter").trim().toLowerCase();
  if (value !== "openrouter" && value !== "moat") {
    throw new ConvexError({
      code: "AI_MISCONFIGURED",
      message: "AI_PROVIDER must be `openrouter` or `moat` on the deployment.",
    });
  }
  return value;
}

function keyModeFromEnv(): KeyMode {
  const value = (env.AI_KEY_MODE ?? "byok").trim().toLowerCase();
  if (value !== "byok" && value !== "server") {
    throw new ConvexError({
      code: "AI_MISCONFIGURED",
      message: "AI_KEY_MODE must be `byok` or `server` on the deployment.",
    });
  }
  return value;
}

function baseUrlFor(provider: Provider): string {
  if (provider === "moat") {
    return env.COMMANDCODE_BASE_URL?.trim() || PROVIDERS.moat.baseUrl;
  }
  return env.OPENROUTER_BASE_URL?.trim() || PROVIDERS.openrouter.baseUrl;
}

function serverKeyFor(provider: Provider): string | undefined {
  const value =
    provider === "moat" ? env.COMMANDCODE_API_KEY : env.OPENROUTER_API_KEY;
  return value?.trim() || undefined;
}

/**
 * BYOK keys are passed per request and never persisted. A server key is read
 * from the deployment env and never returned to the client.
 */
function resolveApiKey(
  provider: Provider,
  keyMode: KeyMode,
  clientKey?: string,
): string {
  if (keyMode === "byok") {
    const key = clientKey?.trim();
    if (!key) {
      throw new ConvexError({
        code: "BYOK_KEY_MISSING",
        message: "Add your provider API key before sending a request.",
      });
    }
    return key;
  }

  const key = serverKeyFor(provider);
  if (!key) {
    throw new ConvexError({
      code: "AI_KEY_MISSING",
      message: "The deployment key for this AI provider is not set.",
    });
  }
  return key;
}

async function requireIdentity(ctx: {
  auth: { getUserIdentity: () => Promise<unknown> };
}): Promise<void> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHENTICATED",
      message: "Sign in to use AI features.",
    });
  }
}

const messageValidator = v.object({
  role: v.union(v.literal("system"), v.literal("user"), v.literal("assistant")),
  content: v.string(),
});

export const config = query({
  args: {},
  returns: v.object({
    provider: v.union(v.literal("openrouter"), v.literal("moat")),
    keyMode: v.union(v.literal("byok"), v.literal("server")),
    baseUrl: v.string(),
  }),
  handler: async () => {
    const provider = providerFromEnv();
    return {
      provider,
      keyMode: keyModeFromEnv(),
      baseUrl: baseUrlFor(provider),
    };
  },
});

export const chat = action({
  args: {
    messages: v.array(messageValidator),
    model: v.string(),
    /** BYOK only. Never stored; required when AI_KEY_MODE=byok. */
    apiKey: v.optional(v.string()),
    temperature: v.optional(v.number()),
  },
  returns: v.object({ content: v.string(), model: v.string() }),
  handler: async (ctx, args): Promise<{ content: string; model: string }> => {
    await requireIdentity(ctx);

    const provider = providerFromEnv();
    const apiKey = resolveApiKey(provider, keyModeFromEnv(), args.apiKey);
    const model = args.model.trim();
    if (!model) {
      throw new ConvexError({
        code: "AI_MODEL_MISSING",
        message: "Choose a model before sending a request.",
      });
    }

    const base = baseUrlFor(provider).replace(/\/+$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: args.messages,
        temperature: args.temperature ?? 0.2,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new ConvexError({
        code: "AI_REQUEST_FAILED",
        message: `AI request failed (${response.status}): ${text.slice(0, 300)}`,
      });
    }

    const json = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };

    return {
      content: json.choices?.[0]?.message?.content ?? "",
      model,
    };
  },
});

export const listModels = action({
  args: {
    /** BYOK only. Omit when the deployment holds the key. */
    apiKey: v.optional(v.string()),
  },
  returns: v.array(
    v.object({
      id: v.string(),
      name: v.optional(v.string()),
      contextLength: v.optional(v.number()),
      promptPrice: v.optional(v.string()),
      completionPrice: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    await requireIdentity(ctx);

    const provider = providerFromEnv();
    const apiKey = resolveApiKey(provider, keyModeFromEnv(), args.apiKey);
    const base = baseUrlFor(provider).replace(/\/+$/, "");

    const response = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!response.ok) {
      const text = await response.text();
      throw new ConvexError({
        code: "AI_MODELS_FAILED",
        message: `Model list request failed (${response.status}): ${text.slice(0, 300)}`,
      });
    }

    const json = (await response.json()) as {
      data?: {
        id?: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
      }[];
    };

    return (json.data ?? [])
      .filter((model) => typeof model.id === "string")
      .map((model) => ({
        id: model.id as string,
        name: model.name,
        contextLength: model.context_length,
        promptPrice:
          model.pricing?.prompt === undefined
            ? undefined
            : String(model.pricing.prompt),
        completionPrice:
          model.pricing?.completion === undefined
            ? undefined
            : String(model.pricing.completion),
      }));
  },
});
