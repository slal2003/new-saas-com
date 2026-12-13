"use client";

import { usePathname } from "next/navigation";
import { ScopeShell } from "@/components/scope/scope-shell";
import { workspaceConfig } from "@/workspace/config";
import { matchWorkspaceRoute, resolveWorkspace } from "@/workspace/resolve";

const plan = resolveWorkspace(workspaceConfig);

export default function DashboardPage() {
  const pathname = usePathname();
  const match = matchWorkspaceRoute(plan, pathname ?? "/dashboard");
  if (!match) return null;
  return <ScopeShell plan={plan} match={match} />;
}
