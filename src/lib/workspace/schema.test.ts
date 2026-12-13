import { describe, expect, it } from "vitest";
import { WORKSPACE_PRESETS } from "./presets";
import { normalizeWorkspace, safeNormalizeWorkspace } from "./schema";
import { WORKSPACE_VERSION } from "./types";

describe("workspace schema", () => {
  it("defaults to the minimal preset", () => {
    const config = normalizeWorkspace(undefined);

    expect(config.version).toBe(WORKSPACE_VERSION);
    expect(config.preset).toBe("minimal");
    expect(config).toEqual(WORKSPACE_PRESETS.minimal);
  });

  it("expands the content-studio preset", () => {
    const config = normalizeWorkspace({ preset: "content-studio" });
    expect(config).toEqual(WORKSPACE_PRESETS["content-studio"]);
  });

  it("replaces preset arrays instead of merging them", () => {
    const config = normalizeWorkspace({
      preset: "minimal",
      navigation: { groups: [{ key: "only", label: "Only", items: ["home"] }] },
    });

    expect(config.navigation.groups).toHaveLength(1);
    expect(config.hierarchy).toEqual(WORKSPACE_PRESETS.minimal.hierarchy);
    expect(config.modules).toEqual(WORKSPACE_PRESETS.minimal.modules);
  });

  it("rejects unknown keys", () => {
    const result = safeNormalizeWorkspace({ preset: "minimal", token: "nope" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.some((issue) => issue.message.includes("token"))).toBe(true);
    }
  });

  it("returns validation issues from safeNormalizeWorkspace", () => {
    const result = safeNormalizeWorkspace({
      preset: "minimal",
      hierarchy: WORKSPACE_PRESETS.minimal.hierarchy.map((layer) =>
        layer.role === "resource" ? { ...layer, path: "derived" as const, derivedFrom: "nope" } : layer,
      ),
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.map((issue) => issue.path)).toEqual(
        expect.arrayContaining(["hierarchy[1].derivedFrom"]),
      );
    }
  });

  it("throws from normalizeWorkspace on an invalid hierarchy", () => {
    expect(() =>
      normalizeWorkspace({
        preset: "minimal",
        hierarchy: WORKSPACE_PRESETS.minimal.hierarchy.map((layer) =>
          layer.role === "resource" ? { ...layer, role: "tenant" as const } : layer,
        ),
      }),
    ).toThrow(/Exactly one layer must have role: tenant/);
  });
});
