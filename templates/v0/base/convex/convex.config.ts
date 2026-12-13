import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import password from "@convex-dev/auth/components/password/convex.config.js";
import username from "@convex-dev/auth/components/username/convex.config.js";

/**
 * Deployment env vars. These are NOT container env vars: the self-hosted
 * action sandbox does not inherit the container environment, so every secret
 * used inside queries/mutations/actions must be declared here, set with
 * `npx convex env set <NAME> <value>`, and read from the generated `env`
 * binding (`import { env } from "./_generated/server"`), never `process.env`.
 */
const app = defineApp({
  env: {
    SITE_URL: v.optional(v.string()),
    STRIPE_SECRET_KEY: v.optional(v.string()),
    STRIPE_WEBHOOK_SECRET: v.optional(v.string()),
    RESEND_API_KEY: v.optional(v.string()),
    // {{#if:ai}}
    // AI (opt-in). `openrouter` + `byok` for customers; `moat` + `server`
    // for the owner. Set with `npx convex env set NAME value`.
    AI_PROVIDER: v.optional(v.string()),
    AI_KEY_MODE: v.optional(v.string()),
    OPENROUTER_API_KEY: v.optional(v.string()),
    COMMANDCODE_API_KEY: v.optional(v.string()),
    OPENROUTER_BASE_URL: v.optional(v.string()),
    COMMANDCODE_BASE_URL: v.optional(v.string()),
    // {{/if:ai}}
  },
});
app.use(auth);
app.use(password);
app.use(username);

export default app;
