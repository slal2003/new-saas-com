import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export const ACCESS_PASS = {
  kind: "builder-pass",
  label: "Builder pass",
  priceCents: 300,
  currency: "usd",
  projectLimit: 3,
} as const;

type AccessCtx = QueryCtx | MutationCtx;

export async function listAccessPasses(
  ctx: AccessCtx,
  ownerId: Id<"users">,
): Promise<Doc<"accessPasses">[]> {
  return await ctx.db
    .query("accessPasses")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .order("desc")
    .collect();
}

export function remainingProjects(pass: Doc<"accessPasses"> | null): number {
  return pass ? Math.max(pass.projectLimit - pass.projectsUsed, 0) : 0;
}

export async function findUsablePass(
  ctx: AccessCtx,
  ownerId: Id<"users">,
): Promise<Doc<"accessPasses"> | null> {
  const passes = await listAccessPasses(ctx, ownerId);
  return passes.find((pass) => pass.projectsUsed < pass.projectLimit) ?? null;
}

export async function accessSummary(ctx: AccessCtx, ownerId: Id<"users">) {
  const passes = await listAccessPasses(ctx, ownerId);
  const activePass = passes.find((pass) => pass.projectsUsed < pass.projectLimit) ?? null;
  return {
    paid: passes.length > 0,
    active: activePass !== null,
    remainingProjects: remainingProjects(activePass),
    projectLimit: ACCESS_PASS.projectLimit,
    priceCents: ACCESS_PASS.priceCents,
    currency: ACCESS_PASS.currency,
    label: ACCESS_PASS.label,
    passCount: passes.length,
  };
}
