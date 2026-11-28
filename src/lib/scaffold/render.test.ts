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
