"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { scopeNodeFor, type ScopeNode } from "@/workspace/scope-chain";
import type { WorkspacePlan, WorkspaceRouteMatch } from "@/workspace/types";
import { ScopeSwitcher } from "./scope-switcher";

export function ScopeBreadcrumb({
  plan,
  match,
  chain,
  interactive,
}: {
  plan: WorkspacePlan;
  match: WorkspaceRouteMatch;
  chain: ScopeNode[];
  interactive: boolean;
}) {
  const visible = plan.breadcrumbLayers
    .map((key) => plan.layers.find((layer) => layer.key === key))
    .filter((layer): layer is NonNullable<typeof layer> => Boolean(layer))
    .filter((layer) => layer.index <= match.layer.index);

  const crumbClass = "rounded px-1 py-0.5 transition-colors hover:bg-accent";
  const currentClass = "font-medium text-foreground";

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
    >
      <Link href="/dashboard" className={crumbClass}>
        Home
      </Link>
      {visible.map((layer) => {
        const isCurrent = layer.index === match.layer.index && !match.module;
        const href = layer.landingRoute ?? layer.listRoute ?? "/dashboard";
        const node = scopeNodeFor(chain, layer.key);
        const label = node?.name ?? layer.label;

        return (
          <span key={layer.key} className="flex items-center gap-1">
            <span aria-hidden>/</span>
            {node && layer.switcher && interactive ? (
              <ScopeSwitcher layer={layer} node={node} />
            ) : (
              <Link
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(crumbClass, isCurrent && currentClass)}
              >
                {label}
              </Link>
            )}
          </span>
        );
      })}
      {match.module ? (
        <span className="flex items-center gap-1">
          <span aria-hidden>/</span>
          <Link
            href={match.module.route}
            aria-current={!match.section ? "page" : undefined}
            className={cn(crumbClass, !match.section && currentClass)}
          >
            {match.module.label}
          </Link>
        </span>
      ) : null}
      {match.section && match.section.key !== match.module?.key ? (
        <span className="flex items-center gap-1">
          <span aria-hidden>/</span>
          <Link
            href={match.section.route}
            aria-current="page"
            className={cn(crumbClass, currentClass)}
          >
            {match.section.label}
          </Link>
        </span>
      ) : null}
    </nav>
  );
}
