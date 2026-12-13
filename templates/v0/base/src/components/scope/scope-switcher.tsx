"use client";

import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { ResolvedLayer } from "@/workspace/types";
import type { ScopeNode } from "@/workspace/scope-chain";
import { replaceRouteParam } from "@/workspace/scope-chain";

type Sibling = { _id: string; name: string; key: string };

export function ScopeSwitcher({
  layer,
  node,
}: {
  layer: ResolvedLayer;
  node: ScopeNode;
}) {
  const siblings = useQuery(api.spaces.listSiblings, {
    spaceId: node.id as Id<"spaces">,
  }) as Sibling[] | undefined;
  const router = useRouter();
  const pathname = usePathname();

  if (!siblings || siblings.length < 2) {
    return <span className="px-1 py-0.5 font-medium text-foreground">{node.name}</span>;
  }

  return (
    <select
      aria-label={`Switch ${layer.label}`}
      value={node.id}
      onChange={(event) =>
        router.push(replaceRouteParam(pathname ?? "", node.id, event.target.value))
      }
      className="cursor-pointer rounded bg-transparent px-1 py-0.5 text-xs font-medium text-foreground hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {siblings.map((sibling) => (
        <option key={sibling._id} value={sibling._id}>
          {sibling.name}
        </option>
      ))}
    </select>
  );
}
