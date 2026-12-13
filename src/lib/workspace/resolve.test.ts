import { describe, expect, it } from "vitest";
import { WORKSPACE_PRESETS } from "./presets";
import { normalizeWorkspace } from "./schema";
import { resolveWorkspace, matchWorkspaceRoute, validateWorkspace, WorkspaceConfigError } from "./resolve";
import type { WorkspaceConfig } from "./types";

function clone(config: WorkspaceConfig): WorkspaceConfig {
  return JSON.parse(JSON.stringify(config)) as WorkspaceConfig;
}

describe("workspace resolver", () => {
  it("resolves the minimal preset", () => {
    const plan = resolveWorkspace(normalizeWorkspace({}));

    expect(plan.layers.map((layer) => layer.key)).toEqual(["organization", "workspace"]);
    expect(plan.tenant.key).toBe("organization");
    expect(plan.resource.key).toBe("workspace");
    expect(plan.containers).toEqual([]);
    expect(plan.resource.segments).toEqual(["workspaces", ":workspaceId"]);
    expect(plan.resource.landingRoute).toBe("/dashboard/workspaces/:workspaceId");
    expect(plan.resource.listRoute).toBe("/dashboard/workspaces");
    expect(plan.modulesByKey.records.route).toBe(
      "/dashboard/workspaces/:workspaceId/records",
    );
    expect(plan.modulesByKey.home.route).toBe("/dashboard");
    expect(plan.nav.map((group) => group.key)).toEqual(["workspace", "account"]);
    expect(plan.breadcrumbLayers).toEqual(["workspace"]);
  });

  it("resolves a derived container without placing it in the URL", () => {
    const plan = resolveWorkspace(normalizeWorkspace({ preset: "content-studio" }));

    expect(plan.layers.map((layer) => layer.key)).toEqual([
      "organization",
      "project",
      "site",
    ]);
    expect(plan.containers.map((layer) => layer.key)).toEqual(["project"]);
    expect(plan.layers[1].landingRoute).toBeNull();
    expect(plan.layers[1].listRoute).toBe("/dashboard/projects");
    expect(plan.resource.landingRoute).toBe("/dashboard/sites/:siteId");
    expect(plan.resource.segments).toEqual(["sites", ":siteId"]);
    expect(plan.modulesByKey.content.sections.map((section) => section.route)).toEqual([
      "/dashboard/sites/:siteId/content",
      "/dashboard/sites/:siteId/content/review",
      "/dashboard/sites/:siteId/content/published",
    ]);
    expect(plan.modulesByKey.plan.route).toBe(
      "/dashboard/sites/:siteId/plan/strategy",
    );
    expect(plan.nav.map((group) => group.items.map((item) => item.key))).toEqual([
      ["home", "projects", "sites"],
      ["content"],
      ["integrations"],
      ["settings"],
    ]);
    expect(plan.breadcrumbLayers).toEqual(["organization", "project", "site"]);
  });

  it("accepts an explicit full hierarchy and modules", () => {
    const plan = resolveWorkspace(
      normalizeWorkspace({
        preset: "minimal",
        hierarchy: [
          {
            key: "organization",
            label: "Organisation",
            plural: "Organisations",
            route: "org",
            role: "tenant",
            parent: null,
            path: "hidden",
            singleton: true,
            switcher: false,
            breadcrumb: "never",
            create: "system",
            archive: "restrict",
          },
          {
            key: "team",
            label: "Team",
            plural: "Teams",
            route: "teams",
            role: "container",
            parent: "organization",
            path: "segment",
            singleton: false,
            switcher: true,
            breadcrumb: "always",
            create: "user",
            archive: "restrict",
          },
          {
            key: "board",
            label: "Board",
            plural: "Boards",
            route: "boards",
            role: "resource",
            parent: "team",
            path: "segment",
            urlParam: "boardId",
            singleton: false,
            switcher: true,
            breadcrumb: "always",
            create: "user",
            archive: "cascade",
          },
        ],
        navigation: {
          groups: [
            { key: "workspace", label: "Workspace", items: ["home", "teams", "boards"] },
          ],
        },
        modules: [
          { key: "home", label: "Home", scope: "account" },
          { key: "teams", label: "Teams", scope: "account" },
          { key: "boards", label: "Boards", scope: "account" },
          { key: "tasks", label: "Tasks", scope: "board" },
        ],
      }),
    );

    expect(plan.resource.landingRoute).toBe("/dashboard/teams/:teamId/boards/:boardId");
    expect(plan.modulesByKey.tasks.route).toBe(
      "/dashboard/teams/:teamId/boards/:boardId/tasks",
    );
  });

  it("reports invalid hierarchies with paths", () => {
    const twoTenants = clone(WORKSPACE_PRESETS.minimal);
    twoTenants.hierarchy[1].role = "tenant";
    expect(validateWorkspace(twoTenants).map((issue) => issue.path)).toEqual(
      expect.arrayContaining(["hierarchy", "hierarchy[1].role"]),
    );

    const brokenParent = clone(WORKSPACE_PRESETS.minimal);
    brokenParent.hierarchy[1].parent = "nope";
    expect(validateWorkspace(brokenParent)).toEqual(
      expect.arrayContaining([
        { path: "hierarchy[1].parent", message: 'Must reference the previous layer "organization".' },
      ]),
    );

    const derivedMismatch = clone(WORKSPACE_PRESETS["content-studio"]);
    derivedMismatch.hierarchy[1].derivedFrom = "project";
    expect(validateWorkspace(derivedMismatch)).toEqual(
      expect.arrayContaining([
        { path: "hierarchy[1].derivedFrom", message: 'Must name the child layer "site".' },
      ]),
    );

    const moduleOnDerived = clone(WORKSPACE_PRESETS["content-studio"]);
    moduleOnDerived.modules.push({ key: "reports", label: "Reports", scope: "project" });
    expect(validateWorkspace(moduleOnDerived)).toEqual(
      expect.arrayContaining([
        {
          path: `modules[${moduleOnDerived.modules.length - 1}].scope`,
          message:
            "Derived and hidden layers cannot own modules; attach the module to an addressable layer.",
        },
      ]),
    );

    const reserved = clone(WORKSPACE_PRESETS["content-studio"]);
    reserved.hierarchy[2].route = "settings";
    expect(validateWorkspace(reserved)).toEqual(
      expect.arrayContaining([
        { path: "hierarchy[2].route", message: '"settings" is reserved by the shell.' },
      ]),
    );

    const unknownNav = clone(WORKSPACE_PRESETS.minimal);
    unknownNav.navigation.groups[0].items.push("nope");
    expect(validateWorkspace(unknownNav)).toEqual(
      expect.arrayContaining([
        { path: "navigation.groups[0].items[3]", message: 'Unknown module "nope".' },
      ]),
    );

    const tooDeep = clone(WORKSPACE_PRESETS.minimal);
    tooDeep.hierarchy.push(
      { ...tooDeep.hierarchy[1], key: "a", route: "a", parent: "workspace" },
      { ...tooDeep.hierarchy[1], key: "b", route: "b", parent: "a" },
      { ...tooDeep.hierarchy[1], key: "c", route: "c", parent: "b" },
      { ...tooDeep.hierarchy[1], key: "d", route: "d", parent: "c" },
    );
    expect(validateWorkspace(tooDeep)).toEqual(
      expect.arrayContaining([
        { path: "hierarchy", message: "At most five layers are supported." },
      ]),
    );
  });

  it("matches concrete paths to module sections and scope landings", () => {
    const plan = resolveWorkspace(normalizeWorkspace({ preset: "content-studio" }));

    const review = matchWorkspaceRoute(plan, "/dashboard/sites/abc/content/review");
    expect(review?.layer.key).toBe("site");
    expect(review?.module?.key).toBe("content");
    expect(review?.section?.key).toBe("review");
    expect(review?.params).toEqual({ siteId: "abc" });

    const landing = matchWorkspaceRoute(plan, "/dashboard/sites/abc");
    expect(landing?.layer.key).toBe("site");
    expect(landing?.module).toBeNull();

    const accountHome = matchWorkspaceRoute(plan, "/dashboard");
    expect(accountHome?.module?.key).toBe("home");
    expect(matchWorkspaceRoute(plan, "/dashboard/unknown/path")).toBeNull();
  });

  it("throws a readable error from resolveWorkspace", () => {
    const broken = clone(WORKSPACE_PRESETS.minimal);
    broken.hierarchy[1].path = "hidden";

    expect(() => resolveWorkspace(broken)).toThrow(WorkspaceConfigError);
    expect(() => resolveWorkspace(broken)).toThrow(/resource layer must appear/);
  });
});
