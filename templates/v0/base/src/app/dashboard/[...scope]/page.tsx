"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { ScopeShell } from "@/components/scope/scope-shell";
import { workspaceConfig } from "@/workspace/config";
import { matchWorkspaceRoute, resolveWorkspace } from "@/workspace/resolve";

const plan = resolveWorkspace(workspaceConfig);

export default function ScopePage() {
  const pathname = usePathname();
  const match = pathname ? matchWorkspaceRoute(plan, pathname) : null;

  if (!match) {
    return (
      <EmptyState
        icon={Compass}
        title="Page not found"
        description={`No workspace route matches ${pathname ?? "this path"}.`}
        action={
          <Button asChild>
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        }
      />
    );
  }

  return <ScopeShell plan={plan} match={match} />;
}
