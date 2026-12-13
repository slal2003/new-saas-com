export const WORKSPACE_VERSION = 1 as const;

export type WorkspacePresetId = "minimal" | "content-studio";

export type WorkspaceLayerRole = "tenant" | "container" | "resource";
export type WorkspaceLayerPath = "segment" | "derived" | "hidden";
export type WorkspaceBreadcrumbVisibility = "always" | "when-multiple" | "never";
export type WorkspaceCreatePolicy = "user" | "admin" | "system";
export type WorkspaceArchivePolicy = "cascade" | "restrict" | "none";

export type WorkspaceLayer = {
  key: string;
  label: string;
  plural: string;
  route: string;
  role: WorkspaceLayerRole;
  parent: string | null;
  path: WorkspaceLayerPath;
  /** Required when `path: "derived"`; names the child that determines it. */
  derivedFrom?: string;
  /** Route parameter name; derived from the key when omitted. */
  urlParam?: string;
  singleton: boolean;
  switcher: boolean;
  breadcrumb: WorkspaceBreadcrumbVisibility;
  create: WorkspaceCreatePolicy;
  archive: WorkspaceArchivePolicy;
  icon?: string;
};

export type WorkspaceSection = {
  key: string;
  label: string;
  /** Route below the module base, e.g. `/content/review`. */
  path: string;
  badge?: string;
};

export type WorkspaceModule = {
  key: string;
  label: string;
  /** A layer key, or `account` for the tenant root. */
  scope: string;
  sections?: WorkspaceSection[];
  landing?: { card?: boolean; metrics?: string[] };
  settings?: boolean;
  badges?: string[];
};

export type WorkspaceNavGroup = {
  key: string;
  label: string;
  items: string[];
};

export type WorkspaceNavigation = {
  groups: WorkspaceNavGroup[];
};

export type WorkspaceConfig = {
  version: typeof WORKSPACE_VERSION;
  preset: WorkspacePresetId;
  hierarchy: WorkspaceLayer[];
  navigation: WorkspaceNavigation;
  modules: WorkspaceModule[];
};

/**
 * The authoring shape stored in `project.yaml`. Arrays replace the preset
 * wholesale; the resolver never deep-merges them.
 */
export type WorkspaceInput = {
  version?: typeof WORKSPACE_VERSION;
  preset?: WorkspacePresetId;
  hierarchy?: WorkspaceLayer[];
  navigation?: WorkspaceNavigation;
  modules?: WorkspaceModule[];
};

export type WorkspaceIssue = {
  path: string;
  message: string;
};

export type ResolvedLayer = WorkspaceLayer & {
  index: number;
  /** Route pattern segments up to and including this layer. */
  segments: string[];
  /** Route parameter name, defaulted from the layer key. */
  urlParam: string;
  landingRoute: string | null;
  listRoute: string | null;
};

export type ResolvedSection = WorkspaceSection & {
  moduleKey: string;
  route: string;
};

export type ResolvedModule = Omit<WorkspaceModule, "sections"> & {
  sections: ResolvedSection[];
  route: string;
  landingRoute: string;
};

export type ResolvedNavItem = {
  key: string;
  label: string;
  groupKey: string;
  route: string;
  badge?: string;
};

export type ResolvedNavGroup = {
  key: string;
  label: string;
  items: ResolvedNavItem[];
};

export type WorkspaceRouteMatch = {
  layer: ResolvedLayer;
  module: ResolvedModule | null;
  section: ResolvedSection | null;
  params: Record<string, string>;
  path: string;
};

export type WorkspacePlan = {
  config: WorkspaceConfig;
  layers: ResolvedLayer[];
  tenant: ResolvedLayer;
  resource: ResolvedLayer;
  containers: ResolvedLayer[];
  modules: ResolvedModule[];
  modulesByKey: Record<string, ResolvedModule>;
  nav: ResolvedNavGroup[];
  /** Layer keys that can appear in the breadcrumb, root first. */
  breadcrumbLayers: string[];
  /** Every canonical route pattern the shell must be able to render. */
  routes: string[];
  warnings: string[];
};
