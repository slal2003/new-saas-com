import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export type Membership = Doc<"memberships">;

export function slugifySpaceKey(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export async function findMembership(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<Membership | null> {
  return await ctx.db
    .query("memberships")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export async function requireMembership(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<Membership> {
  const membership = await findMembership(ctx, userId);
  if (!membership) {
    throw new Error("No organisation yet. Call spaces.ensureDefault first.");
  }
  return membership;
}

/**
 * Creates the tenant root and the owner membership on first use. Idempotent:
 * a second call returns the existing organisation.
 */
export async function bootstrapDefaultOrg(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Id<"organizations">> {
  const existing = await findMembership(ctx, userId);
  if (existing) return existing.orgId;

  const now = Date.now();
  const suffix = userId.replace(/[^a-z0-9]/gi, "").slice(-10).toLowerCase();
  const orgId = await ctx.db.insert("organizations", {
    name: "Personal workspace",
    slug: `personal-${suffix || "account"}`,
    plan: "free",
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
  });

  await ctx.db.insert("memberships", {
    orgId,
    userId,
    role: "owner",
    createdAt: now,
  });

  await ctx.db.insert("auditEvents", {
    orgId,
    actorId: userId,
    action: "organization.created",
    targetType: "organization",
    targetId: orgId,
    metadata: { source: "bootstrap" },
    createdAt: now,
  });

  return orgId;
}

export async function requireSpace(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  spaceId: Id<"spaces">,
): Promise<Doc<"spaces">> {
  const membership = await requireMembership(ctx, userId);
  const space = await ctx.db.get(spaceId);
  if (!space || space.orgId !== membership.orgId) {
    throw new Error("Space not found.");
  }
  return space;
}
