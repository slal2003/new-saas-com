import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUserId } from "./lib/auth";
import {
  bootstrapDefaultOrg,
  findMembership,
  requireSpace,
  slugifySpaceKey,
} from "./lib/scope";

const TYPE_PATTERN = /^[a-z][a-z0-9-]*$/;

export const ensureDefault = mutation({
  args: {},
  returns: v.id("organizations"),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    return await bootstrapDefaultOrg(ctx, userId);
  },
});

export const listByType = query({
  args: { type: v.string() },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const membership = await findMembership(ctx, userId);
    if (!membership) return [];
    const rows = await ctx.db
      .query("spaces")
      .withIndex("by_org_type", (q) =>
        q.eq("orgId", membership.orgId).eq("type", args.type),
      )
      .order("asc")
      .take(100);
    return rows.filter((row) => row.archivedAt === undefined);
  },
});

export const get = query({
  args: { spaceId: v.id("spaces") },
  returns: v.any(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    return await requireSpace(ctx, userId, args.spaceId);
  },
});

/** Root-to-leaf chain for the breadcrumb; bounded by the maximum layer depth. */
export const getChain = query({
  args: { spaceId: v.id("spaces") },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const membership = await findMembership(ctx, userId);
    if (!membership) return [];

    const chain = [];
    let current = await ctx.db.get(args.spaceId);
    let guard = 0;
    while (current && current.orgId === membership.orgId && guard < 8) {
      chain.unshift(current);
      current = current.parentId ? await ctx.db.get(current.parentId) : null;
      guard += 1;
    }
    return chain;
  },
});

/** Siblings under the same parent (or the same type at the org root). */
export const listSiblings = query({
  args: { spaceId: v.id("spaces") },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const space = await requireSpace(ctx, userId, args.spaceId);

    const rows = space.parentId
      ? await ctx.db
          .query("spaces")
          .withIndex("by_parent", (q) => q.eq("parentId", space.parentId))
          .take(100)
      : await ctx.db
          .query("spaces")
          .withIndex("by_org_type", (q) =>
            q.eq("orgId", space.orgId).eq("type", space.type),
          )
          .take(100);

    return rows.filter(
      (row) =>
        row.archivedAt === undefined &&
        row.type === space.type &&
        (space.parentId ? true : row.parentId === undefined),
    );
  },
});

export const create = mutation({
  args: {
    type: v.string(),
    name: v.string(),
    parentId: v.optional(v.id("spaces")),
    metadata: v.optional(v.any()),
  },
  returns: v.id("spaces"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const orgId = await bootstrapDefaultOrg(ctx, userId);
    const name = args.name.trim();
    if (name.length < 1 || name.length > 80) {
      throw new Error("Name must be between 1 and 80 characters.");
    }
    if (!TYPE_PATTERN.test(args.type)) {
      throw new Error("Space type must be a lowercase layer key.");
    }

    if (args.parentId) {
      const parent = await requireSpace(ctx, userId, args.parentId);
      if (parent.type === args.type) {
        throw new Error(`A ${args.type} cannot be its own parent.`);
      }
    }

    const key = slugifySpaceKey(name);
    if (!key) throw new Error("Name must contain at least one letter or number.");

    const duplicate = await ctx.db
      .query("spaces")
      .withIndex("by_org_type_key", (q) =>
        q.eq("orgId", orgId).eq("type", args.type).eq("key", key),
      )
      .first();
    if (duplicate) {
      throw new Error(`A ${args.type} with the key "${key}" already exists.`);
    }

    const now = Date.now();
    const spaceId = await ctx.db.insert("spaces", {
      orgId,
      parentId: args.parentId,
      type: args.type,
      key,
      name,
      metadata: args.metadata,
      position: now,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditEvents", {
      orgId,
      actorId: userId,
      action: "space.created",
      targetType: "space",
      targetId: spaceId,
      metadata: { type: args.type, key, parentId: args.parentId ?? null },
      createdAt: now,
    });

    return spaceId;
  },
});

export const archive = mutation({
  args: { spaceId: v.id("spaces") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const space = await requireSpace(ctx, userId, args.spaceId);

    const children = await ctx.db
      .query("spaces")
      .withIndex("by_parent", (q) => q.eq("parentId", args.spaceId))
      .take(1);
    if (children.length > 0) {
      throw new Error("Archive or move this scope's children first.");
    }

    const now = Date.now();
    await ctx.db.patch(args.spaceId, { archivedAt: now, updatedAt: now });
    await ctx.db.insert("auditEvents", {
      orgId: space.orgId,
      actorId: userId,
      action: "space.archived",
      targetType: "space",
      targetId: args.spaceId,
      createdAt: now,
    });
    return null;
  },
});
