"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { Blocks } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCapabilities } from "@/lib/capabilities";
import { cn } from "@/lib/utils";
import { ModuleContent } from "@/workspace/modules";
import {
  buildDemoChain,
  scopeNodeFor,
  type ScopeNode,
} from "@/workspace/scope-chain";
import type { ResolvedModule, WorkspacePlan, WorkspaceRouteMatch } from "@/workspace/types";
import { ScopeBreadcrumb } from "./scope-breadcrumb";

type SpaceRow = {
  _id: string;
  parentId?: string | null;
  type: string;
  key: string;
  name: string;
};

function ConvexBootstrap() {
  const ensureDefault = useMutation(api.spaces.ensureDefault);
  useEffect(() => {
    void ensureDefault({});
  }, [ensureDefault]);
  return null;
}

function ScopeLanding({
  modules,
  layerLabel,
}: {
  modules: ResolvedModule[];
  layerLabel: string;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {modules.map((module) => (
        <Card key={module.key}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Blocks className="size-4 text-primary" /> {module.label}
            </CardTitle>
            <CardDescription>
              {module.sections.length > 1
                ? `${module.sections.length} sections`
                : `${layerLabel} ${module.label.toLowerCase()}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {module.sections.slice(0, 3).map((section) => (
              <Button key={section.key} size="sm" variant="outline" asChild>
                <Link href={section.route}>{section.label}</Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ScopeShellView({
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
  const isAccountScope = match.layer.role === "tenant";
  const scopedModules = plan.modules.filter((module) =>
    isAccountScope
      ? module.scope === "account" || module.scope === plan.tenant.key
      : module.scope === match.layer.key,
  );
  const contextName =
    scopeNodeFor(chain, match.layer.key)?.name ??
    match.params[match.layer.urlParam] ??
    match.layer.label;
  const listHref = match.layer.listRoute;

  return (
    <div className="space-y-5">
      <ScopeBreadcrumb plan={plan} match={match} chain={chain} interactive={interactive} />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-bold tracking-tight">{contextName}</h1>
            <Badge variant="subtle">{match.layer.label}</Badge>
            <Badge variant="outline">{plan.config.preset}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {plan.layers.map((layer) => layer.label).join(" → ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {scopedModules.length} modules
          </span>
          {listHref && listHref !== match.path ? (
            <Button size="sm" variant="outline" asChild>
              <Link href={listHref}>All {match.layer.plural.toLowerCase()}</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <nav className="flex flex-wrap gap-1" aria-label={`${match.layer.label} sections`}>
        {scopedModules.map((module) => {
          const active = match.module?.key === module.key;
          return (
            <Link
              key={module.key}
              href={module.route}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {module.label}
            </Link>
          );
        })}
      </nav>

      {match.module ? (
        <ModuleContent plan={plan} match={match} />
      ) : (
        <ScopeLanding modules={scopedModules} layerLabel={match.layer.label} />
      )}
    </div>
  );
}

function ConvexScopeShell({
  plan,
  match,
}: {
  plan: WorkspacePlan;
  match: WorkspaceRouteMatch;
}) {
  const spaceId = match.params[match.layer.urlParam];
  const rows = useQuery(
    api.spaces.getChain,
    spaceId ? { spaceId: spaceId as Id<"spaces"> } : "skip",
  ) as SpaceRow[] | undefined;
  const chain: ScopeNode[] = (rows ?? []).map((row) => ({
    id: row._id,
    parentId: row.parentId ?? null,
    type: row.type,
    key: row.key,
    name: row.name,
  }));

  return (
    <>
      <ConvexBootstrap />
      <ScopeShellView
        plan={plan}
        match={match}
        chain={chain}
        interactive
      />
    </>
  );
}

export function ScopeShell({
  plan,
  match,
}: {
  plan: WorkspacePlan;
  match: WorkspaceRouteMatch;
}) {
  const capabilities = getCapabilities();

  if (capabilities.data.mode === "convex") {
    return <ConvexScopeShell plan={plan} match={match} />;
  }

  return (
    <ScopeShellView
      plan={plan}
      match={match}
      chain={buildDemoChain(plan, match)}
      interactive={false}
    />
  );
}
