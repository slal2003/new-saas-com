import { describe, expect, it } from "vitest";
import { DEMO_PROJECT_SPEC, normalizeProjectSpec } from "@/lib/spec/schema";
import { renderScaffold } from "@/lib/scaffold/render";

describe("deterministic renderer", () => {
  it("renders the base with generated spec, setup, env example, and lock", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);

    expect(rendered.slug).toBe("northstar-notes");
    expect(Object.keys(rendered.files)).toEqual(
      expect.arrayContaining([
        "package.json",
        "project.yaml",
        "SETUP.md",
        ".env.example",
        "template.lock",
        "src/app/theme.css",
        "src/app/page.tsx",
        "convex/schema.ts",
        "src/workspace/config.json",
        "src/workspace/config.ts",
        "src/workspace/resolve.ts",
        "src/workspace/types.ts",
        "src/components/scope/scope-shell.tsx",
        "Dockerfile",
        ".dockerignore",
        "infra/convex/docker-compose.yml",
        "src/features/email/README.md",
        "src/features/analytics/README.md",
      ]),
    );
    expect(rendered.files["project.yaml"]).toContain("name: northstar-notes");
    expect(rendered.files["SETUP.md"]).toContain("Convex Auth v2");
    expect(rendered.files["template.lock"]).toContain(rendered.lock.checksum);
    expect(rendered.lock.files.length).toBeGreaterThan(20);
  });

  it("ships a deployable Dockerfile and standalone output", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);

    expect(rendered.files["Dockerfile"]).toContain("RUN mkdir -p public");
    expect(rendered.files["Dockerfile"]).toContain("/app/.next/standalone");
    expect(rendered.files["next.config.ts"]).toContain('output: "standalone"');
    expect(rendered.files[".env.example"]).toContain(
      "The action sandbox does not inherit container env",
    );
    expect(rendered.files["SETUP.md"]).toContain("npx convex env set");
    expect(rendered.files["SETUP.md"]).toContain("does **not** inherit container env");
  });

  it("renders a payments:none project with billing none and no Stripe vars", async () => {
    const none = normalizeProjectSpec({
      name: "no-payments",
      description: "A project that does not take payments at all.",
      payments: "none",
      domain: "no-payments.example.com",
    });
    const rendered = await renderScaffold(none);

    expect(rendered.files[".env.example"]).toContain("NEXT_PUBLIC_BILLING_MODE=none");
    expect(rendered.files["SETUP.md"]).toContain("NEXT_PUBLIC_BILLING_MODE=none");
    expect(rendered.files["SETUP.md"]).not.toContain("STRIPE_SECRET_KEY |");
    expect(rendered.files[".env.example"]).not.toContain("STRIPE_SECRET_KEY=");
  });

  it("quickstart works: .env.example ships a dev-safe app URL (cp → npm run dev)", async () => {
    // The README quickstart is `cp .env.example .env.local; npm run dev`
    // with the promise that an empty .env.local runs in demo mode. An
    // empty NEXT_PUBLIC_APP_URL breaks that promise: `new URL("")`
    // throws "Invalid URL" at module load (observed 2026-12-09 on
    // filmcaption-com). The example must carry the localhost default.
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);

    expect(rendered.files[".env.example"]).toContain(
      "NEXT_PUBLIC_APP_URL=http://localhost:3000",
    );
    expect(rendered.files[".env.example"]).not.toMatch(/^NEXT_PUBLIC_APP_URL=$/m);
    // Secrets stay blank — only dev-safe vars carry defaults.
    expect(rendered.files[".env.example"]).toMatch(/^NEXT_PUBLIC_CONVEX_URL=$/m);
  });

  it("documents the verified self-hosted Convex topology", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);
    const compose = rendered.files["infra/convex/docker-compose.yml"];

    expect(compose).toContain("ghcr.io/convex/convex-backend:latest");
    expect(compose).toContain("POSTGRES_URL");
    // Convex maps instance-name hyphens to underscores for the database name.
    expect(compose).toContain("POSTGRES_DB=${POSTGRES_DB:-northstar_notes}");
    expect(compose).not.toContain("image: ghcr.io/get-convex");
    expect(compose).toContain("expose:");
    expect(rendered.files["infra/convex/README.md"]).toContain("exactly 32 bytes");
  });

  it("substitutes every token", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);
    for (const [path, content] of Object.entries(rendered.files)) {
      expect(content, path).not.toMatch(/\{\{[^}]+\}\}/);
    }
    expect(rendered.files["README.md"]).toContain("northstar-notes");
    expect(rendered.files["src/components/logo.tsx"]).toContain("northstar-notes");
  });

  it("is byte-stable across renders", async () => {
    const first = await renderScaffold(DEMO_PROJECT_SPEC);
    const second = await renderScaffold(DEMO_PROJECT_SPEC);
    expect(second.files).toEqual(first.files);
    expect(second.lock).toEqual(first.lock);
  });

  it("emits the resolved workspace config and keeps the preset in YAML", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);
    const config = JSON.parse(rendered.files["src/workspace/config.json"]);

    expect(config.preset).toBe("minimal");
    expect(config.hierarchy.map((layer: { key: string }) => layer.key)).toEqual([
      "organization",
      "workspace",
    ]);
    expect(rendered.files["project.yaml"]).toContain("workspace:");
    expect(rendered.files["project.yaml"]).toContain("preset: minimal");
    expect(rendered.files["src/components/dashboard-shell.tsx"]).toContain(
      "resolveWorkspace(workspaceConfig)",
    );
  });

  it("renders a content-studio hierarchy with a derived container", async () => {
    const spec = normalizeProjectSpec({
      name: "content-studio",
      description: "A content studio with projects and sites.",
      workspace: { preset: "content-studio" },
    });
    const rendered = await renderScaffold(spec);
    const config = JSON.parse(rendered.files["src/workspace/config.json"]);

    expect(config.hierarchy.map((layer: { key: string }) => layer.key)).toEqual([
      "organization",
      "project",
      "site",
    ]);
    expect(config.hierarchy[1].path).toBe("derived");
    expect(config.hierarchy[2].route).toBe("sites");
    expect(config.modules.some((module: { key: string }) => module.key === "content")).toBe(
      true,
    );
    expect(rendered.files["project.yaml"]).toContain("preset: content-studio");
  });

  it("omits infra when Convex Cloud is selected", async () => {
    const cloud = normalizeProjectSpec({
      name: "cloud-app",
      description: "A project using hosted Convex instead of self-hosting.",
      deploy: {
        provider: "dokploy",
        convex: "cloud",
        dns: "cloudflare",
        registrar: "dynadot",
      },
    });
    const rendered = await renderScaffold(cloud);
    expect(Object.keys(rendered.files).some((path) => path.startsWith("infra/convex/"))).toBe(
      false,
    );
  });

  it("includes the AI module and its generated-api hook only when enabled", async () => {
    const withAi = normalizeProjectSpec({
      name: "customer-ai",
      description: "Customers bring their own OpenRouter key.",
      features: { ai: { provider: "openrouter", keys: "byok" } },
    });
    const rendered = await renderScaffold(withAi);

    expect(Object.keys(rendered.files)).toEqual(
      expect.arrayContaining([
        "convex/ai.ts",
        "src/features/ai/README.md",
        "src/features/ai/settings-card.tsx",
        "src/features/ai/use-ai.ts",
        "src/app/dashboard/settings/page.tsx",
      ]),
    );
    expect(rendered.files["convex/_generated/api.d.ts"]).toContain(
      'import type * as ai from "../ai.js"',
    );
    expect(rendered.files["src/components/dashboard-shell.tsx"]).toContain("AI settings");
    expect(rendered.files[".env.example"]).toContain("AI_PROVIDER=");
    expect(rendered.files[".env.example"]).toContain("OPENROUTER_BASE_URL=");
    expect(rendered.files[".env.example"]).not.toContain("OPENROUTER_API_KEY=");
    expect(rendered.files["SETUP.md"]).toContain("## 3b. AI provider");
    expect(rendered.files["SETUP.md"]).toContain("per-user BYOK keys");
  });

  it("omits AI files, imports, and nav when the module is off", async () => {
    const rendered = await renderScaffold(DEMO_PROJECT_SPEC);

    expect(Object.keys(rendered.files)).not.toContain("convex/ai.ts");
    expect(rendered.files["convex/_generated/api.d.ts"]).not.toContain('as ai from');
    expect(rendered.files["src/components/dashboard-shell.tsx"]).not.toContain("AI settings");
    expect(rendered.files["src/components/dashboard-shell.tsx"]).not.toContain("KeyRound");
    expect(rendered.files["SETUP.md"]).not.toContain("## 3b. AI provider");
    for (const [path, content] of Object.entries(rendered.files)) {
      expect(content, path).not.toMatch(/\{\{#if:/);
    }
  });

  it("rejects secret-like keys", async () => {
    await expect(
      renderScaffold({ ...DEMO_PROJECT_SPEC, apiKey: "sk_live_nope" }),
    ).rejects.toThrow(/env var names, not secrets/);
  });

  it("refuses to render a blocked plan", async () => {
    const complex = normalizeProjectSpec({
      name: "complex-app",
      description: "A product with a heavy FastAPI backend.",
      structure: "complex",
      backend: { advanced: "fastapi", database: "postgres" },
    });
    await expect(renderScaffold(complex)).rejects.toThrow(/simple only/);
  });
});
