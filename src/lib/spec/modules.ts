import type { ResolvedProjectSpec } from "@/lib/spec/schema";

export type BaseModuleId =
  | "app-shell"
  | "auth"
  | "dashboard"
  | "settings"
  | "billing"
  | "convex-base"
  | "infra-convex";

export type FeatureModuleId = "demo" | "blog" | "email" | "analytics" | "ai";

export type TemplateModuleId = BaseModuleId | FeatureModuleId;

export type PlanEnvVar = {
  name: string;
  visibility: "public" | "server";
  required: boolean;
  description: string;
  /**
   * Dev-safe value emitted into .env.example. Secrets stay undefined
   * (blank); only vars that work out of the box locally (e.g. the app
   * URL) carry a default — an empty NEXT_PUBLIC_APP_URL crashes
   * `new URL()` at module load (observed 2026-12-09).
   */
  default?: string;
};

/**
 * An opt-in feature module. The registry is the single place that maps a
 * spec flag to template files, plan modules, env vars, and warnings, so
 * adding a feature does not require parallel edits in schema, yaml, plan,
 * renderer, and the intake form.
 */
export type FeatureModule = {
  id: FeatureModuleId;
  module: TemplateModuleId;
  /** Template paths gated by this module (none for flag-only modules). */
  pathPrefixes: string[];
  enabled: (spec: ResolvedProjectSpec) => boolean;
  envVars: (spec: ResolvedProjectSpec) => PlanEnvVar[];
  warning?: (spec: ResolvedProjectSpec) => string | undefined;
};

const EMAIL_ENV_VARS: PlanEnvVar[] = [
  {
    name: "RESEND_API_KEY",
    visibility: "server",
    required: true,
    description: "Resend API key for transactional email.",
  },
];

const ANALYTICS_ENV_VARS: PlanEnvVar[] = [
  {
    name: "NEXT_PUBLIC_POSTHOG_KEY",
    visibility: "public",
    required: true,
    description: "PostHog project key for analytics.",
  },
];

/**
 * AI provider policy:
 * - Customers bring their own OpenRouter key (`openrouter` + `byok`).
 * - The owner runs on CommandCode Moat (`moat` + `server`).
 *
 * Moat is OpenAI-compatible at /inference/v1, but that endpoint requires a
 * Moat membership; CommandCode's /provider/v1 accepts any Command Code API
 * key and is available as a base-URL override for that case.
 */
function aiEnvVars(spec: ResolvedProjectSpec): PlanEnvVar[] {
  const { provider, keys } = spec.features.ai;
  if (provider === "none") return [];

  const vars: PlanEnvVar[] = [
    {
      name: "AI_PROVIDER",
      visibility: "server",
      required: true,
      description: "Convex deployment env: `openrouter` (customers) or `moat` (owner).",
    },
    {
      name: "AI_KEY_MODE",
      visibility: "server",
      required: true,
      description: "Convex deployment env: `byok` (per-user key) or `server` (deployment key).",
    },
  ];

  if (keys === "server") {
    vars.push(
      provider === "moat"
        ? {
            name: "COMMANDCODE_API_KEY",
            visibility: "server",
            required: true,
            description: "CommandCode API key with Moat access. Never sent to the client.",
          }
        : {
            name: "OPENROUTER_API_KEY",
            visibility: "server",
            required: true,
            description: "OpenRouter API key used by the Convex proxy. Never sent to the client.",
          },
    );
  }

  vars.push(
    provider === "moat"
      ? {
          name: "COMMANDCODE_BASE_URL",
          visibility: "server",
          required: false,
          description:
            "Optional override. Defaults to https://api.commandcode.ai/inference/v1 (Moat); use .../provider/v1 for any Command Code API key.",
        }
      : {
          name: "OPENROUTER_BASE_URL",
          visibility: "server",
          required: false,
          description: "Optional override. Defaults to https://openrouter.ai/api/v1.",
        },
  );

  return vars;
}

export const FEATURE_MODULES: FeatureModule[] = [
  {
    id: "demo",
    module: "demo",
    pathPrefixes: [],
    enabled: (spec) => spec.features.demo,
    envVars: () => [],
  },
  {
    id: "blog",
    module: "blog",
    pathPrefixes: ["src/features/blog/"],
    enabled: (spec) => spec.features.blog,
    envVars: () => [],
    warning: () => "Blog module is included as an opt-in folder.",
  },
  {
    id: "email",
    module: "email",
    pathPrefixes: ["src/features/email/"],
    enabled: (spec) => spec.features.email === "resend",
    envVars: () => EMAIL_ENV_VARS,
    warning: () => "Email module is included; RESEND_API_KEY must be set by hand.",
  },
  {
    id: "analytics",
    module: "analytics",
    pathPrefixes: ["src/features/analytics/"],
    enabled: (spec) => spec.features.analytics === "posthog",
    envVars: () => ANALYTICS_ENV_VARS,
    warning: () =>
      "Analytics module is included; NEXT_PUBLIC_POSTHOG_KEY must be set by hand.",
  },
  {
    id: "ai",
    module: "ai",
    pathPrefixes: ["src/features/ai/", "convex/ai.ts", "src/app/dashboard/settings/"],
    enabled: (spec) => spec.features.ai.provider !== "none",
    envVars: aiEnvVars,
    warning: (spec) => {
      const { provider, keys } = spec.features.ai;
      if (provider === "none") return undefined;
      const keyNote =
        keys === "server"
          ? "a Convex deployment key"
          : "per-user BYOK keys kept in the browser";
      return `AI module included: ${provider} with ${keyNote}. Keys are never stored in the spec or logs.`;
    },
  },
];

export function enabledFeatureModules(spec: ResolvedProjectSpec): FeatureModule[] {
  return FEATURE_MODULES.filter((feature) => feature.enabled(spec));
}

export function isModulePathIncluded(
  relPath: string,
  spec: ResolvedProjectSpec,
): boolean {
  return FEATURE_MODULES.every(
    (feature) =>
      feature.enabled(spec) ||
      !feature.pathPrefixes.some((prefix) => relPath.startsWith(prefix)),
  );
}
