"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Blocks, CheckCircle2, Download, FolderKanban, Loader2, Plus, SlidersHorizontal } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { getCapabilities } from "@/lib/capabilities";
import { DEMO_PROJECTS } from "@/lib/demo/fixtures";
import { relativeTime } from "@/lib/format";

type ProjectRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  structure: string;
  auth: string;
  status: string;
  templateVersion: string;
  updatedAt: number | string;
};

function DownloadScaffoldButton({ projectId, slug }: { projectId: string; slug: string }) {
  const specDoc = useQuery(api.specs.latestForProject, {
    projectId: projectId as Id<"projects">,
  });
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (!specDoc?.spec) return;
    setDownloading(true);
    setError(null);
    try {
      const response = await fetch("/api/scaffold", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ spec: specDoc.spec }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
        throw new Error(payload?.message ?? payload?.error ?? "Scaffold download failed.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${slug || "project"}-v0.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Scaffold download failed.");
    } finally {
      setDownloading(false);
    }
  }

  const disabled = downloading || !specDoc?.spec;
  return (
    <div className="space-y-1">
      <Button size="sm" variant="outline" onClick={() => void download()} disabled={disabled}>
        {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
        Download scaffold
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function ProjectsView({
  projects,
  source,
  createdSlug = null,
}: {
  projects: ProjectRow[];
  source: string;
  createdSlug?: string | null;
}) {
  const createdProject = createdSlug
    ? projects.find((project) => project.slug === createdSlug)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Projects</h1>
            <Badge variant={source === "convex" ? "success" : "subtle"}>{source}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Every project keeps immutable spec snapshots and a template version pin.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" asChild>
            <Link href="/projects/new">
              <Plus className="size-3.5" /> New project
            </Link>
          </Button>
        </div>
      </div>

      {createdSlug && (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-primary">
              <CheckCircle2 className="size-4" /> Project created
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {createdProject?.name ?? createdSlug} is saved with its spec snapshot, template pin,
              and one build slot used.
            </p>
          </div>
          <Badge variant="outline" className="w-fit">
            saved to Convex
          </Badge>
        </div>
      )}

      {projects.length === 0 ? (
        <EmptyState
          icon={Blocks}
          title="No projects yet"
          description="Build a project from a validated spec to create the first one."
          action={
            <Button asChild>
              <Link href="/projects/new">Open the intake</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((project) => (
            <Card
              key={project.id}
              className={project.slug === createdSlug ? "border-primary/50" : undefined}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <FolderKanban className="size-4 text-primary" />
                      {project.name}
                    </CardTitle>
                    <CardDescription className="mt-1 line-clamp-2">
                      {project.description}
                    </CardDescription>
                  </div>
                  <Badge variant={project.status === "ready" ? "success" : "subtle"}>
                    {project.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline">{project.structure}</Badge>
                  <Badge variant="outline">{project.auth}</Badge>
                  <Badge variant="outline">v{project.templateVersion}</Badge>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-mono">{project.slug}</span>
                  <span>updated {relativeTime(project.updatedAt)}</span>
                </div>
                {source === "convex" && (
                  <div className="pt-1">
                    <DownloadScaffoldButton projectId={project.id} slug={project.slug} />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function FixturesProjects() {
  return (
    <ProjectsView
      source="fixtures"
      projects={DEMO_PROJECTS.map((project) => ({
        id: project.id,
        name: project.name,
        slug: project.slug,
        description:
          project.id === "demo-project-1"
            ? "A focused note-taking SaaS for independent consultants."
            : "A tiny invoicing app with Stripe subscriptions.",
        structure: project.structure,
        auth: project.auth,
        status: project.status,
        templateVersion: project.templateVersion,
        updatedAt: project.updatedAt,
      }))}
    />
  );
}

function ConvexProjects() {
  const projects = useQuery(api.projects.list);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const created = params.get("created");
    if (!created) return;
    setCreatedSlug(created);
    params.delete("created");
    const search = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
    );
  }, []);

  if (projects === undefined) {
    return <p className="text-sm text-muted-foreground">Loading projects…</p>;
  }
  return (
    <ProjectsView
      source="convex"
      createdSlug={createdSlug}
      projects={projects.map((project) => ({
        id: project._id,
        name: project.name,
        slug: project.slug,
        description: project.description,
        structure: project.structure,
        auth: project.auth,
        status: project.status,
        templateVersion: project.templateVersion,
        updatedAt: project.updatedAt,
      }))}
    />
  );
}

export function ProjectsList() {
  const capabilities = getCapabilities();
  if (capabilities.data.mode === "convex") return <ConvexProjects />;
  if (capabilities.data.mode === "fixtures") return <FixturesProjects />;
  return (
    <EmptyState
      icon={SlidersHorizontal}
      title="Data is not configured"
      description="Set NEXT_PUBLIC_CONVEX_URL to list live projects, or use development with an empty env file for fixtures."
      action={
        <Button asChild>
          <Link href="/setup">Open setup checklist</Link>
        </Button>
      }
    />
  );
}
