import type { WorkspacePlan, WorkspaceRouteMatch } from "./types";

export type ScopeNode = {
  id: string;
  parentId: string | null;
  type: string;
  key: string;
  name: string;
};

/** Demo hierarchy used in fixtures mode; ids are stable and human-readable. */
export const DEMO_SCOPE_SPACES: ScopeNode[] = [
  { id: "demo-project", parentId: null, type: "project", key: "acme", name: "Acme Studio" },
  { id: "demo-team", parentId: null, type: "team", key: "core", name: "Core Team" },
  { id: "demo-workspace", parentId: null, type: "workspace", key: "personal", name: "Personal" },
  { id: "demo-site", parentId: "demo-project", type: "site", key: "docs", name: "Docs" },
  { id: "demo-site-blog", parentId: "demo-project", type: "site", key: "blog", name: "Blog" },
  { id: "demo-board", parentId: "demo-team", type: "board", key: "roadmap", name: "Roadmap" },
];

export function scopeNodeFor(
  chain: ScopeNode[],
  layerKey: string,
): ScopeNode | undefined {
  return chain.find((node) => node.type === layerKey);
}

/** Builds a plausible chain for fixtures mode, honoring the URL resource id. */
export function buildDemoChain(
  plan: WorkspacePlan,
  match: WorkspaceRouteMatch,
): ScopeNode[] {
  const chain: ScopeNode[] = [];
  for (const layer of plan.layers) {
    if (layer.index > match.layer.index) break;
    const demo = DEMO_SCOPE_SPACES.find((node) => node.type === layer.key);
    if (!demo) continue;
    const fromUrl = match.params[layer.urlParam];
    chain.push({
      ...demo,
      id: layer.index === match.layer.index && fromUrl ? fromUrl : demo.id,
    });
  }
  return chain;
}

/**
 * Swaps one route parameter while preserving the rest of the path, so a
 * switcher keeps the current module/section when the sibling supports it.
 */
export function replaceRouteParam(
  pathname: string,
  current: string,
  next: string,
): string {
  const segments = pathname.split("/");
  const index = segments.indexOf(current);
  if (index === -1) return pathname;
  segments[index] = encodeURIComponent(next);
  return segments.join("/");
}
