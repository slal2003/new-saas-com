import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import {
  findSecretLikeKeys,
  normalizeProjectSpec,
  type ResolvedProjectSpec,
} from "@/lib/spec/schema";
import { toProjectYaml } from "@/lib/spec/yaml";
import {
  assertRenderable,
  resolveProjectPlan,
  slugify,
  TEMPLATE_ID,
  TEMPLATE_VERSION,
  type ProjectPlan,
} from "@/lib/spec/plan";
import {
  enabledFeatureModules,
  isModulePathIncluded,
} from "@/lib/spec/modules";

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
]);

const GENERATED_AT = "2020-01-01T00:00:00.000Z";
const LOCK_SCHEMA_VERSION = 1;

export type TemplateLock = {
  schemaVersion: number;
  template: { id: string; version: string; structure: string };
  specHash: string;
  files: { path: string; sha256: string }[];
  checksum: string;
};

export type RenderedScaffold = {
  slug: string;
  files: Record<string, string>;
  lock: TemplateLock;
  plan: ProjectPlan;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function isIncluded(relPath: string, spec: ResolvedProjectSpec): boolean {
  if (relPath.endsWith(".DS_Store")) return false;
  if (relPath.startsWith("infra/convex/") && spec.deploy.convex !== "self-hosted") {
    return false;
  }
  return isModulePathIncluded(relPath, spec);
}

async function walk(root: string, current = root): Promise<string[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(current, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(root, full)));
    } else if (entry.isFile()) {
      files.push(toPosix(relative(root, full)));
    }
  }
  return files;
}

function substitutions(spec: ResolvedProjectSpec, slug: string): Record<string, string> {
  return {
    "{{project.name}}": spec.name,
    "{{project.slug}}": slug,
    // Convex derives its Postgres database name from INSTANCE_NAME with hyphens
    // replaced by underscores, so the compose default must match.
    "{{project.slug_db}}": slug.replace(/-/g, "_"),
    "{{project.description}}": spec.description,
    "{{project.domain}}": spec.domain ?? "localhost:3000",
    "{{spec.structure}}": spec.structure,
    "{{spec.frontend}}": spec.frontend,
    "{{spec.audience}}": spec.audience,
    "{{spec.auth}}": spec.auth,
    "{{spec.payments}}": spec.payments,
    "{{spec.backend.advanced}}": spec.backend.advanced,
    "{{spec.backend.database}}": spec.backend.database,
    "{{spec.deploy.provider}}": spec.deploy.provider,
    "{{spec.deploy.convex}}": spec.deploy.convex,
    "{{spec.deploy.dns}}": spec.deploy.dns,
    "{{spec.deploy.registrar}}": spec.deploy.registrar,
    "{{spec.features.demo}}": String(spec.features.demo),
    "{{spec.features.blog}}": String(spec.features.blog),
    "{{spec.features.email}}": spec.features.email,
    "{{spec.features.analytics}}": spec.features.analytics,
    "{{spec.features.ai.provider}}": spec.features.ai.provider,
    "{{spec.features.ai.keys}}": spec.features.ai.keys,
    "{{spec.templateVersion}}": spec.templateVersion,
    "{{generatedBy}}": `new-saas ${TEMPLATE_ID} ${TEMPLATE_VERSION}`,
    "{{generatedAt}}": GENERATED_AT,
  };
}

/**
 * Drops lines guarded by `// {{#if:<moduleId>}}` … `// {{/if:<moduleId>}}`
 * when the module is disabled. Needed for always-shipped files (generated
 * stubs, nav bars) that reference opt-in modules without being gated
 * themselves.
 */
function applyConditionals(
  content: string,
  enabled: Set<string>,
  path: string,
): string {
  const lines = content.split("\n");
  const output: string[] = [];
  const stack: { id: string; enabled: boolean }[] = [];

  for (const line of lines) {
    const open = line.match(/^\s*\/\/ \{\{#if:([\w.]+)\}\}\s*$/);
    if (open) {
      stack.push({ id: open[1], enabled: enabled.has(open[1]) });
      continue;
    }

    const close = line.match(/^\s*\/\/ \{\{\/if:([\w.]+)\}\}\s*$/);
    if (close) {
      const current = stack.pop();
      if (!current || current.id !== close[1]) {
        throw new Error(`Unbalanced conditional in ${path}: ${line.trim()}`);
      }
      continue;
    }

    if (stack.every((entry) => entry.enabled)) output.push(line);
  }

  if (stack.length > 0) {
    throw new Error(`Unclosed conditional in ${path}: ${stack[stack.length - 1].id}`);
  }

  return output.join("\n");
}

function substitute(content: string, values: Record<string, string>, path: string): string {
  let output = content;
  for (const [token, value] of Object.entries(values)) {
    output = output.split(token).join(value);
  }
  const leftover = output.match(/\{\{[^}]+\}\}/g);
  if (leftover) {
    throw new Error(`Unresolved template token(s) in ${path}: ${leftover.join(", ")}`);
  }
  return output;
}

function buildEnvExample(plan: ProjectPlan): string {
  const lines = [
    "# Generated by new-saas. Copy to .env.local and fill values there.",
    "# Never commit filled values. Secret values are intentionally blank.",
    "#",
    "# Where values live:",
    "# - NEXT_PUBLIC_* values are needed at BUILD time (Next inlines literal",
    "#   reads into the client bundle) and at RUNTIME (server components,",
    "#   middleware, auth routes). On Dokploy/Docker, set them as application",
    "#   env as well as build args; build args alone are not enough.",
    "# - Convex function secrets are DEPLOYMENT env vars, not container env.",
    "#   The action sandbox does not inherit container env. Declare them in",
    "#   convex/convex.config.ts with defineApp({ env }) and",
    "#   set them with `npx convex env set NAME value`.",
    "",
  ];
  for (const envVar of plan.envVars) {
    const billingNone =
      envVar.name === "NEXT_PUBLIC_BILLING_MODE" && plan.payments === "none";
    lines.push(`# ${envVar.description}`);
    if (envVar.default !== undefined) {
      lines.push(`# Dev-safe default below — set the production value at deploy.`);
      lines.push(`${envVar.name}=${billingNone ? "none" : envVar.default}`);
    } else {
      lines.push(`${envVar.name}=${billingNone ? "none" : ""}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function buildSetupDoc(plan: ProjectPlan, spec: ResolvedProjectSpec): string {
  const envLines = plan.envVars
    .map(
      (envVar) =>
        `| \`${envVar.name}\` | ${envVar.visibility} | ${envVar.required ? "yes" : "no"} | ${envVar.description} |`,
    )
    .join("\n");

  const infraLines = plan.infra
    .map(
      (step) =>
        `1. **${step.title}** (${step.provider}, stubbed)\n   ${step.description}`,
    )
    .join("\n");

  const billingValue = plan.payments === "none" ? "none" : "stripe";
  const appUrl = spec.domain ? `https://${spec.domain}` : "https://<domain>";

  const ai = spec.features.ai;
  const aiSection =
    ai.provider === "none"
      ? ""
      : `## 3b. AI provider

This project uses **${ai.provider}** with **${ai.keys === "server" ? "a Convex deployment key" : "per-user BYOK keys"}**.

Customers: \`openrouter\` + \`byok\`. Owner: \`moat\` + \`server\`.

\`\`\`bash
npx convex env set AI_PROVIDER ${ai.provider}
npx convex env set AI_KEY_MODE ${ai.keys}
${
  ai.keys === "server"
    ? ai.provider === "moat"
      ? "npx convex env set COMMANDCODE_API_KEY <your key>"
      : "npx convex env set OPENROUTER_API_KEY <your key>"
    : "# BYOK: each user sets their own key at /dashboard/settings"
}
\`\`\`

${
  ai.provider === "moat"
    ? "Moat's `https://api.commandcode.ai/inference/v1` requires a Moat membership. If you only have a Command Code API key, set `COMMANDCODE_BASE_URL=https://api.commandcode.ai/provider/v1` instead."
    : "OpenRouter: keys are created at https://openrouter.ai/keys. The model list endpoint is public; the proxy sends the user's key per request."
}

No key is written to \`project.yaml\`, the client bundle, or logs.

`;


  return `# ${spec.name} — setup

Generated deterministically from \`project.yaml\` by new-saas ${TEMPLATE_ID} ${TEMPLATE_VERSION}.

## 1. Open the app without integrations

\`\`\`bash
cp .env.example .env.local
npm install
npm run dev
\`\`\`

With an empty \`.env.local\`, the app runs in demo mode: demo auth, fixtures, and no checkout.
Demo mode is rejected in production.

## 2. Wire Convex

\`\`\`bash
npx convex dev
\`\`\`

Copy the deployment URL into \`NEXT_PUBLIC_CONVEX_URL\`, then set:

\`\`\`bash
NEXT_PUBLIC_AUTH_MODE=real
NEXT_PUBLIC_DATA_MODE=convex
\`\`\`

Auth is **${plan.auth.provider}**. ${plan.auth.reason}

## 3. Environment variables

| Variable | Visibility | Required | Purpose |
| --- | --- | --- | --- |
${envLines}

### Where env values live

There are two separate environments. Mixing them up is the most common
deployment failure.

**App container (build + runtime):** every \`NEXT_PUBLIC_*\` value.

- Next inlines **literal** \`process.env.NEXT_PUBLIC_*\` reads into the client
  bundle at build time. Dynamic access (\`env[key]\`) is not inlined and reads
  \`undefined\` in production browsers.
- Server components, middleware, and auth routes read \`process.env\` at runtime.
- On Dokploy/Docker, pass them as **build args** and bind them as **runtime
  application env**. Build args alone do not reach the runner stage.

**Convex deployment:** anything used inside queries/mutations/actions.

The self-hosted Convex action sandbox does **not** inherit container env vars
(\`Object.keys(process.env)\` is empty inside actions). Declare secrets in
\`convex/convex.config.ts\`:

\`\`\`ts
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    SITE_URL: v.optional(v.string()),
    STRIPE_SECRET_KEY: v.optional(v.string()),
  },
});

export default app;
\`\`\`

Set the values on the deployment and read them from the generated binding:

\`\`\`bash
npx convex env set SITE_URL ${appUrl}
npx convex env set STRIPE_SECRET_KEY sk_live_...
\`\`\`

\`\`\`ts
import { env } from "./_generated/server";
// inside an action: env.STRIPE_SECRET_KEY
\`\`\`

Never read \`process.env\` inside Convex functions. The spec never contains
secret values; reference env var names only.

${aiSection}## 4. Deploy

The base ships a multi-stage \`Dockerfile\` (Next.js standalone output). When
\`deploy.convex: self-hosted\`, also apply \`infra/convex/docker-compose.yml\` — see
\`infra/convex/README.md\` for the verified environment (32-byte
\`INSTANCE_SECRET\`, \`POSTGRES_URL\` without a database name, \`expose\` + Dokploy
routing).

\`\`\`bash
docker build \\
  --build-arg NEXT_PUBLIC_APP_URL=${appUrl} \\
  --build-arg NEXT_PUBLIC_CONVEX_URL=https://<convex-deployment> \\
  --build-arg NEXT_PUBLIC_AUTH_MODE=real \\
  --build-arg NEXT_PUBLIC_DATA_MODE=convex \\
  --build-arg NEXT_PUBLIC_BILLING_MODE=${billingValue} \\
  -t ${plan.slug} .
\`\`\`

Set the same \`NEXT_PUBLIC_*\` values as runtime env on the platform. The
\`Dockerfile\` re-declares them in the runner stage, but the platform's
application env is still the source of truth.

## 5. Infrastructure (stubbed in v0)

Plan only; no provider API is called by this build.

${infraLines}

## 6. Verify

\`\`\`bash
npm run typecheck
npm run test
npm run build
\`\`\`

All three must pass before handoff.
`;
}

function buildLock(
  spec: ResolvedProjectSpec,
  files: Record<string, string>,
): TemplateLock {
  const entries = Object.keys(files)
    .sort()
    .map((path) => ({ path, sha256: sha256(files[path]) }));
  const checksum = sha256(
    entries.map((entry) => `${entry.path}\0${entry.sha256}`).join("\0"),
  );

  return {
    schemaVersion: LOCK_SCHEMA_VERSION,
    template: { id: TEMPLATE_ID, version: TEMPLATE_VERSION, structure: spec.structure },
    specHash: sha256(toProjectYaml(spec)),
    files: entries,
    checksum,
  };
}

export async function renderScaffold(input: unknown): Promise<RenderedScaffold> {
  const secretKeys = findSecretLikeKeys(input);
  if (secretKeys.length > 0) {
    throw new Error(
      `Specs must reference env var names, not secrets. Remove: ${secretKeys.join(", ")}`,
    );
  }

  const spec = normalizeProjectSpec(input);
  const plan = resolveProjectPlan(spec);
  assertRenderable(plan);

  const templateRoot = join(process.cwd(), "templates", "v0", "base");
  const values = substitutions(spec, plan.slug);
  const enabledModules = new Set(
    enabledFeatureModules(spec).map((feature) => feature.id),
  );
  const templateFiles = await walk(templateRoot);
  const files: Record<string, string> = {};

  for (const relPath of templateFiles) {
    if (!isIncluded(relPath, spec)) continue;
    const extension = relPath.slice(relPath.lastIndexOf("."));
    if (BINARY_EXTENSIONS.has(extension)) {
      throw new Error(`Template file ${relPath} is binary; v0 templates must be text.`);
    }
    const raw = await readFile(/* turbopackIgnore: true */ join(templateRoot, relPath), "utf8");
    files[relPath] = substitute(
      applyConditionals(raw, enabledModules, relPath),
      values,
      relPath,
    );
  }

  files["project.yaml"] = toProjectYaml(spec);
  files[".env.example"] = buildEnvExample(plan);
  files["SETUP.md"] = buildSetupDoc(plan, spec);
  files["src/workspace/config.json"] = `${JSON.stringify(spec.workspace, null, 2)}\n`;

  const lock = buildLock(spec, files);
  files["template.lock"] = `${JSON.stringify(lock, null, 2)}\n`;

  return { slug: plan.slug, files, lock, plan };
}

export function scaffoldFilename(slug: string): string {
  return `${slug}-${TEMPLATE_ID}.zip`;
}

export { slugify };
