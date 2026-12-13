import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const roleValidator = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("editor"),
  v.literal("viewer"),
);

export default defineSchema({
  /** App profile for a Convex Auth user. The auth component owns usernames. */
  users: defineTable({
    name: v.string(),
    imageUrl: v.optional(v.string()),
    lastSeenAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),

  /** Tenant root. One default organisation per user until teams ship. */
  organizations: defineTable({
    name: v.string(),
    slug: v.string(),
    plan: v.string(),
    createdBy: v.id("users"),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_created_by", ["createdBy"]),

  memberships: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    role: roleValidator,
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_org", ["orgId"])
    .index("by_org_user", ["orgId", "userId"]),

  /**
   * Generic hierarchy node. `type` is the configured layer key (project, site,
   * workspace, ...). Module tables reference the resource space and carry
   * `orgId` plus the denormalized `scopeId` they need for indexing.
   */
  spaces: defineTable({
    orgId: v.id("organizations"),
    parentId: v.optional(v.id("spaces")),
    type: v.string(),
    key: v.string(),
    name: v.string(),
    metadata: v.optional(v.any()),
    position: v.number(),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org_type", ["orgId", "type"])
    .index("by_parent", ["parentId"])
    .index("by_org_type_key", ["orgId", "type", "key"])
    .index("by_org_archived", ["orgId", "archivedAt"]),

  /** Scoped key/value overrides: account -> container -> resource. */
  settings: defineTable({
    orgId: v.id("organizations"),
    scopeType: v.string(),
    scopeId: v.string(),
    key: v.string(),
    value: v.any(),
    updatedAt: v.number(),
  }).index("by_org_scope_key", ["orgId", "scopeType", "scopeId", "key"]),

  auditEvents: defineTable({
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    metadata: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_created_at", ["orgId", "createdAt"])
    .index("by_target", ["targetType", "targetId"]),

  /** Sample domain table. Replace with your product's entities. */
  notes: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    body: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_owner", ["ownerId"]),
});
