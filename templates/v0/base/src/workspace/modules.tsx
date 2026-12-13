"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Layers, Plus, Sparkles } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/ui/input";
import { getCapabilities } from "@/lib/capabilities";
import type { ResolvedLayer, WorkspacePlan, WorkspaceRouteMatch } from "@/workspace/types";

export type ModuleProps = {
  plan: WorkspacePlan;
  match: WorkspaceRouteMatch;
};

function HomeModule({ plan }: ModuleProps) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Tenant</CardDescription>
            <CardTitle className="text-lg">{plan.tenant.label}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {plan.config.preset} preset
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Layers</CardDescription>
            <CardTitle className="text-lg">{plan.layers.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {plan.layers.map((layer) => layer.label).join(" → ")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Modules</CardDescription>
            <CardTitle className="text-lg">{plan.modules.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {plan.modules.map((module) => module.label).join(", ")}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Navigation</CardTitle>
          <CardDescription>
            Sidebar and breadcrumbs read the same workspace config.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {plan.nav.map((group) => (
            <div key={group.key}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {group.label}
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                {group.items.map((item) => (
                  <Button key={item.key} size="sm" variant="outline" asChild>
                    <Link href={item.route}>{item.label}</Link>
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ConvexCollection({ layer }: { layer: ResolvedLayer }) {
  const rows = useQuery(api.spaces.listByType, { type: layer.key });
  const createSpace = useMutation(api.spaces.create);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    try {
      await createSpace({ type: layer.key, name });
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create it.");
    }
  }

  if (rows === undefined) {
    return <p className="text-sm text-muted-foreground">Loading {layer.plural.toLowerCase()}…</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3 sm:flex-row sm:items-center">
        <Input
          placeholder={`New ${layer.label.toLowerCase()} name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="sm:max-w-xs"
        />
        <Button size="sm" onClick={() => void create()} disabled={!name.trim()}>
          <Plus className="size-3.5" /> Add {layer.label.toLowerCase()}
        </Button>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={`No ${layer.plural.toLowerCase()} yet`}
          description={`Create the first ${layer.label.toLowerCase()} to populate this scope.`}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => (
            <Card key={row._id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{row.name}</CardTitle>
                <CardDescription className="font-mono text-[11px]">{row.key}</CardDescription>
              </CardHeader>
              <CardContent>
                <Badge variant="subtle">{layer.label}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function CollectionModule({ plan, match, layer }: ModuleProps & { layer: ResolvedLayer }) {
  const capabilities = getCapabilities();
  const active = match.module !== null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{match.module?.label}</h2>
        <p className="text-xs text-muted-foreground">
          {layer.plural} in {plan.tenant.label.toLowerCase()}
        </p>
      </div>
      {active && capabilities.data.mode === "convex" ? (
        <ConvexCollection layer={layer} />
      ) : (
        <EmptyState
          icon={Layers}
          title={`${layer.plural} live here`}
          description={
            capabilities.data.mode === "convex"
              ? `Create the first ${layer.label.toLowerCase()}.`
              : "Connect Convex to manage real scopes. Fixtures mode shows the shell only."
          }
        />
      )}
    </div>
  );
}

function SettingsModule({ plan, match }: ModuleProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{match.module?.label}</CardTitle>
        <CardDescription>
          Scoped settings resolve from the resource to the account default.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          Preset: <span className="font-mono">{plan.config.preset}</span>
        </p>
        <p className="text-muted-foreground">
          Scope: <span className="font-mono">{match.layer.key}</span>
        </p>
        <Button size="sm" variant="outline" asChild>
          <Link href="/setup">Open setup</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function PlaceholderModule({ match }: ModuleProps) {
  const sections = match.module?.sections ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4 text-primary" /> {match.module?.label}
        </CardTitle>
        <CardDescription>
          This module is part of the shell. Add its domain component in
          {" "}
          <code className="rounded bg-muted px-1">src/workspace/modules.tsx</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {sections.map((section) => (
          <Button
            key={section.key}
            size="sm"
            variant={section.key === match.section?.key ? "default" : "outline"}
            asChild
          >
            <Link href={section.route}>{section.label}</Link>
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}

export function ModuleContent(props: ModuleProps) {
  const { plan, match } = props;
  if (!match.module) return null;
  if (match.module.key === "home") return <HomeModule {...props} />;
  if (match.module.key === "settings") return <SettingsModule {...props} />;

  const layer = plan.layers.find((candidate) => candidate.key === match.module!.key);
  if (layer) return <CollectionModule {...props} layer={layer} />;
  return <PlaceholderModule {...props} />;
}
