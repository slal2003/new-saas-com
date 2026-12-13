import {
  WORKSPACE_VERSION,
  type WorkspaceConfig,
  type WorkspacePresetId,
} from "./types";

const minimal: WorkspaceConfig = {
  version: WORKSPACE_VERSION,
  preset: "minimal",
  hierarchy: [
    {
      key: "organization",
      label: "Account",
      plural: "Accounts",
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
      key: "workspace",
      label: "Workspace",
      plural: "Workspaces",
      route: "workspaces",
      role: "resource",
      parent: "organization",
      path: "segment",
      urlParam: "workspaceId",
      singleton: false,
      switcher: true,
      breadcrumb: "always",
      create: "user",
      archive: "cascade",
    },
  ],
  navigation: {
    groups: [
      { key: "workspace", label: "Workspace", items: ["home", "workspaces", "records"] },
      { key: "account", label: "Account", items: ["settings"] },
    ],
  },
  modules: [
    { key: "home", label: "Home", scope: "account" },
    { key: "workspaces", label: "Workspaces", scope: "account", landing: { card: true } },
    { key: "records", label: "Records", scope: "workspace", landing: { card: true } },
    { key: "settings", label: "Settings", scope: "account" },
  ],
};

const contentStudio: WorkspaceConfig = {
  version: WORKSPACE_VERSION,
  preset: "content-studio",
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
      breadcrumb: "always",
      create: "system",
      archive: "restrict",
    },
    {
      key: "project",
      label: "Project",
      plural: "Projects",
      route: "projects",
      role: "container",
      parent: "organization",
      path: "derived",
      derivedFrom: "site",
      singleton: false,
      switcher: true,
      breadcrumb: "always",
      create: "user",
      archive: "restrict",
    },
    {
      key: "site",
      label: "Site",
      plural: "Sites",
      route: "sites",
      role: "resource",
      parent: "project",
      path: "segment",
      urlParam: "siteId",
      singleton: false,
      switcher: true,
      breadcrumb: "always",
      create: "user",
      archive: "cascade",
    },
  ],
  navigation: {
    groups: [
      { key: "workspace", label: "Workspace", items: ["home", "projects", "sites"] },
      { key: "content", label: "Content", items: ["content"] },
      { key: "connect", label: "Connect", items: ["integrations"] },
      { key: "account", label: "Account", items: ["settings"] },
    ],
  },
  modules: [
    { key: "home", label: "Home", scope: "account" },
    { key: "projects", label: "Projects", scope: "account", landing: { card: true } },
    { key: "sites", label: "Sites", scope: "account", landing: { card: true } },
    {
      key: "content",
      label: "Content",
      scope: "site",
      landing: { card: true, metrics: ["records", "pendingReview", "published"] },
      sections: [
        { key: "library", label: "Library", path: "/content" },
        { key: "review", label: "Review queue", path: "/content/review", badge: "pendingReview" },
        { key: "published", label: "Published", path: "/content/published" },
      ],
    },
    { key: "create", label: "Create", scope: "site" },
    {
      key: "plan",
      label: "Plan",
      scope: "site",
      sections: [
        { key: "strategy", label: "Strategy", path: "/plan/strategy" },
        { key: "marketing", label: "Marketing plan", path: "/plan/marketing" },
      ],
    },
    { key: "research", label: "Research", scope: "site" },
    { key: "health", label: "Health", scope: "site" },
    { key: "activity", label: "Activity", scope: "site" },
    { key: "integrations", label: "Integrations", scope: "account" },
    { key: "settings", label: "Settings", scope: "account" },
  ],
};

export const WORKSPACE_PRESETS: Record<WorkspacePresetId, WorkspaceConfig> = {
  minimal,
  "content-studio": contentStudio,
};

export const WORKSPACE_PRESET_IDS = Object.keys(WORKSPACE_PRESETS) as WorkspacePresetId[];

/** True when the config still matches its preset exactly, so YAML can store the preset name alone. */
export function isPresetWorkspace(config: WorkspaceConfig): boolean {
  const preset = WORKSPACE_PRESETS[config.preset];
  return (
    config.version === preset.version &&
    JSON.stringify(config.hierarchy) === JSON.stringify(preset.hierarchy) &&
    JSON.stringify(config.navigation) === JSON.stringify(preset.navigation) &&
    JSON.stringify(config.modules) === JSON.stringify(preset.modules)
  );
}
