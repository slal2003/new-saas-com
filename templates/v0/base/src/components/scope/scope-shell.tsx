"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useMutation } from "convex/react";
import { Blocks } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCapabilities } from "@/lib/capabilities";
import { cn } from "@/lib/utils";
import { ModuleContent } from "@/workspace/modules";
import type { ResolvedModule, WorkspacePlan, WorkspaceRouteMatch } from "@/workspace/types";
import { ScopeBreadcrumb } from "./scope-breadcrumb";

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

export function ScopeShell({
  plan,
  match,
}: {
  plan: WorkspacePlan;
  match: WorkspaceRouteMatch;
}) {
  const capabilities = getCapabilities();
  const isAccountScope = match.layer.role === "tenant";
  const scopedModules = plan.modules.filter((module) =>
    isAccountScope
      ? module.scope === "account" || module.scope === plan.tenant.key
      : module.scope === match.layer.key,
  );
  const contextName =
    match.params[match.layer.urlParam] ?? match.layer.label;
  const listHref = match.layer.listRoute;

  return (
    <div className="space-y-5">
      {capabilities.data.mode === "convex" ? <ConvexBootstrap /> : null}
      <ScopeBreadcrumb plan={plan} match={match} />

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
