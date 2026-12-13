import type {
  ResolvedLayer,
  ResolvedModule,
  ResolvedNavGroup,
  ResolvedSection,
  WorkspaceConfig,
  WorkspaceIssue,
  WorkspaceLayer,
  WorkspaceModule,
  WorkspacePlan,
  WorkspaceRouteMatch,
  WorkspaceSection,
} from "./types";

const RESERVED_ROUTES = new Set([
  "api",
  "auth",
  "dashboard",
  "invite",
  "new",
  "results",
  "settings",
  "setup",
  "sign-in",
  "signup",
  "signout",
]);

const KEY_PATTERN = /^[a-z][a-z0-9-]*$/;
const ROUTE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PATH_PATTERN = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/;

export class WorkspaceConfigError extends Error {
  readonly issues: WorkspaceIssue[];

  constructor(issues: WorkspaceIssue[]) {
    super(issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "));
    this.name = "WorkspaceConfigError";
    this.issues = issues;
  }
}

export function defaultUrlParam(layer: WorkspaceLayer): string {
  if (layer.urlParam) return layer.urlParam;
  const camel = layer.key.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
  return `${camel}Id`;
}

function routeFromSegments(segments: string[]): string {
  return ["dashboard", ...segments].join("/").replace(/\/+/g, "/");
}

function segmentsThrough(layers: WorkspaceLayer[], index: number): string[] {
  const segments: string[] = [];
  for (let i = 0; i <= index; i += 1) {
    const layer = layers[i];
    if (layer.path === "segment") {
      segments.push(layer.route, `:${defaultUrlParam(layer)}`);
    }
  }
  return segments;
}

function joinRoute(base: string, path: string): string {
  if (!path) return base;
  return `${base}${path}`.replace(/\/+/g, "/");
}

function sectionDefaults(module: WorkspaceModule): WorkspaceSection[] {
  if (module.sections && module.sections.length > 0) return module.sections;
  const path = module.key === "home" ? "" : `/${module.key}`;
  return [{ key: module.key, label: module.label, path }];
}

export function validateWorkspace(config: WorkspaceConfig): WorkspaceIssue[] {
  const issues: WorkspaceIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  const layers = config.hierarchy;

  if (layers.length < 2) {
    add("hierarchy", "A workspace needs at least two layers (tenant + resource).");
  }
  if (layers.length > 5) {
    add("hierarchy", "At most five layers are supported.");
  }

  const tenants = layers.filter((layer) => layer.role === "tenant");
  if (tenants.length !== 1) {
    add("hierarchy", "Exactly one layer must have role: tenant.");
  }
  if (layers.length > 0 && layers[0].role !== "tenant") {
    add("hierarchy[0].role", "The tenant layer must be first.");
  }
  if (layers.length > 0 && layers[0].parent !== null) {
    add("hierarchy[0].parent", "The tenant layer has no parent.");
  }

  for (let i = 1; i < layers.length; i += 1) {
    const expected = layers[i - 1].key;
    if (layers[i].parent !== expected) {
      add(
        `hierarchy[${i}].parent`,
        `Must reference the previous layer "${expected}".`,
      );
    }
  }

  const keys = new Set<string>();
  const routes = new Set<string>();
  layers.forEach((layer, index) => {
    const at = `hierarchy[${index}]`;
    if (!KEY_PATTERN.test(layer.key)) {
      add(`${at}.key`, "Use lowercase letters, numbers, and hyphens.");
    }
    if (keys.has(layer.key)) {
      add(`${at}.key`, `Duplicate layer key "${layer.key}".`);
    }
    keys.add(layer.key);

    if (!ROUTE_PATTERN.test(layer.route)) {
      add(`${at}.route`, "Use a lowercase URL segment.");
    }
    if (routes.has(layer.route)) {
      add(`${at}.route`, `Duplicate route segment "${layer.route}".`);
    }
    routes.add(layer.route);
    if (layer.path === "segment" && RESERVED_ROUTES.has(layer.route)) {
      add(`${at}.route`, `"${layer.route}" is reserved by the shell.`);
    }

    if (layer.urlParam && !/^[a-z][A-Za-z0-9]*$/.test(layer.urlParam)) {
      add(`${at}.urlParam`, "Use a camelCase route parameter name.");
    }
    if (layer.singleton && layer.role === "resource") {
      add(`${at}.singleton`, "The resource layer cannot be a singleton.");
    }

    if (layer.path === "derived") {
      const child = layers[index + 1];
      if (!child) {
        add(`${at}.derivedFrom`, "A derived layer needs a child layer.");
      } else if (layer.derivedFrom !== child.key) {
        add(`${at}.derivedFrom`, `Must name the child layer "${child.key}".`);
      }
    } else if (layer.derivedFrom) {
      add(`${at}.derivedFrom`, "Only layers with path: derived use derivedFrom.");
    }
  });

  const resources = layers.filter((layer) => layer.role === "resource");
  if (resources.length !== 1) {
    add("hierarchy", "Exactly one layer must have role: resource.");
  }
  const last = layers[layers.length - 1];
  if (last && last.role !== "resource") {
    add(`hierarchy[${layers.length - 1}].role`, "The resource layer must be last.");
  }
  if (last && last.path !== "segment") {
    add(
      `hierarchy[${layers.length - 1}].path`,
      "The resource layer must appear in the URL (path: segment).",
    );
  }

  const addressable = new Set<string>();
  if (layers[0]?.role === "tenant") addressable.add(layers[0].key);
  layers.forEach((layer) => {
    if (layer.path === "segment") addressable.add(layer.key);
  });

  const moduleKeys = new Set<string>();
  const moduleRoutes = new Set<string>();
  config.modules.forEach((module, index) => {
    const at = `modules[${index}]`;
    if (moduleKeys.has(module.key)) {
      add(`${at}.key`, `Duplicate module key "${module.key}".`);
    }
    moduleKeys.add(module.key);

    if (module.scope !== "account" && !keys.has(module.scope)) {
      add(`${at}.scope`, `Unknown layer "${module.scope}".`);
    }
    if (module.scope !== "account" && !addressable.has(module.scope)) {
      add(
        `${at}.scope`,
        "Derived and hidden layers cannot own modules; attach the module to an addressable layer.",
      );
    }

    const sections = sectionDefaults(module);
    const sectionKeys = new Set<string>();
    sections.forEach((section, sectionIndex) => {
      const sectionAt = `${at}.sections[${sectionIndex}]`;
      if (sectionKeys.has(section.key)) {
        add(`${sectionAt}.key`, `Duplicate section key "${section.key}".`);
      }
      sectionKeys.add(section.key);

      if (section.path !== "" && !PATH_PATTERN.test(section.path)) {
        add(`${sectionAt}.path`, "Use an absolute path such as /content/review.");
      }
      const expected = `/${module.key}`;
      const valid =
        section.path === expected ||
        section.path.startsWith(`${expected}/`) ||
        (module.key === "home" && section.path === "");
      if (!valid) {
        add(`${sectionAt}.path`, `Must live under "${expected}".`);
      }
    });

    const route = joinRoute(`/${module.scope}`, sections[0]?.path ?? "");
    if (moduleRoutes.has(route)) {
      add(`${at}.key`, `Duplicate module route "${route}" in scope "${module.scope}".`);
    }
    moduleRoutes.add(route);
  });

  const groupKeys = new Set<string>();
  config.navigation.groups.forEach((group, groupIndex) => {
    const at = `navigation.groups[${groupIndex}]`;
    if (groupKeys.has(group.key)) {
      add(`${at}.key`, `Duplicate navigation group "${group.key}".`);
    }
    groupKeys.add(group.key);

    group.items.forEach((item, itemIndex) => {
      if (!moduleKeys.has(item)) {
        add(`${at}.items[${itemIndex}]`, `Unknown module "${item}".`);
      }
    });
  });

  return issues;
}

export function resolveWorkspace(config: WorkspaceConfig): WorkspacePlan {
  const issues = validateWorkspace(config);
  if (issues.length > 0) throw new WorkspaceConfigError(issues);

  const layers: ResolvedLayer[] = config.hierarchy.map((layer, index) => {
    const segments = segmentsThrough(config.hierarchy, index);
    const landingRoute =
      layer.role === "tenant"
        ? "/dashboard"
        : layer.path === "derived" || layer.path === "hidden"
          ? null
          : `/${routeFromSegments(segments)}`;
    const listRoute =
      layer.role === "tenant" || layer.path === "hidden"
        ? null
        : `/dashboard/${layer.route}`;

    return {
      ...layer,
      index,
      segments,
      urlParam: defaultUrlParam(layer),
      landingRoute,
      listRoute,
    };
  });

  const tenant = layers.find((layer) => layer.role === "tenant")!;
  const resource = layers.find((layer) => layer.role === "resource")!;
  const containers = layers.filter((layer) => layer.role === "container");
  const layerByKey = new Map(layers.map((layer) => [layer.key, layer]));

  const modules: ResolvedModule[] = config.modules.map((module) => {
    const isAccount = module.scope === "account" || module.scope === tenant.key;
    const base = isAccount ? "/dashboard" : layerByKey.get(module.scope)!.landingRoute!;
    const sections: ResolvedSection[] = sectionDefaults(module).map((section) => ({
      ...section,
      moduleKey: module.key,
      route: joinRoute(base, section.path),
    }));
    return {
      ...module,
      sections,
      route: sections[0].route,
      landingRoute: base,
    };
  });

  const modulesByKey = Object.fromEntries(
    modules.map((module) => [module.key, module]),
  ) as Record<string, ResolvedModule>;

  const nav: ResolvedNavGroup[] = config.navigation.groups.map((group) => ({
    key: group.key,
    label: group.label,
    items: group.items.map((key) => {
      const module = modulesByKey[key];
      const badge = module.sections.find((section) => section.badge)?.badge;
      return { key, label: module.label, groupKey: group.key, route: module.route, badge };
    }),
  }));

  const routes = new Set<string>(["/dashboard"]);
  for (const layer of layers) {
    if (layer.landingRoute) routes.add(layer.landingRoute);
    if (layer.listRoute) routes.add(layer.listRoute);
  }
  for (const module of modules) {
    routes.add(module.route);
    for (const section of module.sections) routes.add(section.route);
  }

  const navKeys = new Set(nav.flatMap((group) => group.items.map((item) => item.key)));
  const warnings: string[] = [];
  if (layers.length === 5) {
    warnings.push("Five-layer hierarchies are supported but discouraged; four is the practical maximum.");
  }
  for (const module of modules) {
    const isAccount = module.scope === "account" || module.scope === tenant.key;
    if (isAccount && !navKeys.has(module.key)) {
      warnings.push(`Account module "${module.key}" is not reachable from the global navigation.`);
    }
  }

  return {
    config,
    layers,
    tenant,
    resource,
    containers,
    modules,
    modulesByKey,
    nav,
    breadcrumbLayers: config.hierarchy
      .filter((layer) => layer.breadcrumb !== "never")
      .map((layer) => layer.key),
    routes: [...routes].sort(),
    warnings,
  };
}

function matchPattern(pattern: string, pathname: string): Record<string, string> | null {
  const patternParts = pattern.split("/").filter(Boolean);
  const pathParts = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const expected = patternParts[i];
    const actual = pathParts[i];
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeURIComponent(actual);
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

function layerForScope(plan: WorkspacePlan, scope: string): ResolvedLayer {
  return scope === "account" || scope === plan.tenant.key
    ? plan.tenant
    : plan.layers.find((layer) => layer.key === scope)!;
}

/**
 * Resolve a concrete dashboard pathname to its scope, module, and section.
 * Module routes win over layer landings so a list module and a scope landing
 * can coexist on the same prefix.
 */
export function matchWorkspaceRoute(
  plan: WorkspacePlan,
  pathname: string,
): WorkspaceRouteMatch | null {
  for (const module of plan.modules) {
    for (const section of module.sections) {
      const params = matchPattern(section.route, pathname);
      if (params) {
        return {
          layer: layerForScope(plan, module.scope),
          module,
          section,
          params,
          path: pathname,
        };
      }
    }
  }

  for (const layer of plan.layers) {
    if (!layer.landingRoute) continue;
    const params = matchPattern(layer.landingRoute, pathname);
    if (params) {
      return { layer, module: null, section: null, params, path: pathname };
    }
  }

  return null;
}
