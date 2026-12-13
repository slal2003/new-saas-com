import { describe, expect, it } from "vitest";
import { matchWorkspaceRoute, resolveWorkspace } from "./resolve";
import { normalizeWorkspace } from "./schema";
import { buildDemoChain, replaceRouteParam, scopeNodeFor } from "./scope-chain";

describe("scope chain", () => {
  const contentStudio = resolveWorkspace(
    normalizeWorkspace({ preset: "content-studio" }),
  );

  it("builds a demo chain that honors the URL resource id", () => {
    const match = matchWorkspaceRoute(
      contentStudio,
      "/dashboard/sites/site-123/content/review",
    )!;
    const chain = buildDemoChain(contentStudio, match);

    expect(chain.map((node) => node.type)).toEqual(["project", "site"]);
    expect(chain[1].id).toBe("site-123");
    expect(chain[1].name).toBe("Docs");
    expect(scopeNodeFor(chain, "project")?.name).toBe("Acme Studio");
  });

  it("builds a single-node chain for the minimal preset", () => {
    const minimal = resolveWorkspace(normalizeWorkspace({}));
    const match = matchWorkspaceRoute(minimal, "/dashboard/workspaces/ws-1")!;
    const chain = buildDemoChain(minimal, match);

    expect(chain.map((node) => node.type)).toEqual(["workspace"]);
    expect(chain[0].id).toBe("ws-1");
    expect(chain[0].name).toBe("Personal");
  });

  it("switches only the matching route segment", () => {
    expect(
      replaceRouteParam("/dashboard/sites/abc/content/review", "abc", "xyz"),
    ).toBe("/dashboard/sites/xyz/content/review");
    expect(replaceRouteParam("/dashboard/sites/abc", "nope", "xyz")).toBe(
      "/dashboard/sites/abc",
    );
  });
});
