import { ConvexError, v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
} from "./_generated/server";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ACCESS_PASS, accessSummary } from "./lib/access";
import { requireUserId } from "./lib/auth";

const STRIPE_API = "https://api.stripe.com/v1";

type CheckoutSession = {
  id: string;
  url: string | null;
  status: string;
  payment_status: string;
  client_reference_id: string | null;
  amount_total: number | null;
  currency: string | null;
};

async function requireActionUserId(ctx: ActionCtx): Promise<Id<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({ code: "UNAUTHENTICATED", message: "Sign in to continue." });
  }
  const session = await ctx.runQuery(components.auth.public.getSession, {
    sessionId: identity.subject,
  });
  if (!session) {
    throw new ConvexError({ code: "UNAUTHENTICATED", message: "Your session has expired." });
  }
  return session.userId as Id<"users">;
}

function siteUrl(): string {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

async function stripeRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const secret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secret) {
    throw new ConvexError({
      code: "BILLING_NOT_CONFIGURED",
      message: "Stripe is not configured on this deployment.",
    });
  }
  const response = await fetch(`${STRIPE_API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${secret}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new ConvexError({
      code: "STRIPE_ERROR",
      message: "Stripe rejected the request. Check the deployment keys.",
    });
  }
  return (await response.json()) as T;
}

const methodValidator = v.object({
  name: v.string(),
  profile: v.any(),
});

export const createUser = internalMutation({
  args: { method: methodValidator },
  returns: v.id("users"),
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("users", {
      name: args.method.name === "usernamePassword" ? "New account" : "New account",
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const onSignIn = internalMutation({
  args: {
    method: methodValidator,
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, { lastSeenAt: Date.now(), updatedAt: Date.now() });
    return null;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .collect();
    return { user, projectCount: projects.length };
  },
});

/** Public pricing for the one-time builder pass. Single source for the UI. */
export const accessPricing = query({
  args: {},
  handler: async () => ({
    priceCents: ACCESS_PASS.priceCents,
    currency: ACCESS_PASS.currency,
    projectLimit: ACCESS_PASS.projectLimit,
    label: ACCESS_PASS.label,
  }),
});

export const accessStatus = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    return await accessSummary(ctx, userId);
  },
});

export const accessStatusForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => accessSummary(ctx, args.userId),
});

export const passBySession = internalQuery({
  args: { stripeSessionId: v.string() },
  handler: async (ctx, args) => {
    const pass = await ctx.db
      .query("accessPasses")
      .withIndex("by_session", (q) => q.eq("stripeSessionId", args.stripeSessionId))
      .unique();
    return pass ? { passId: pass._id, ownerId: pass.ownerId } : null;
  },
});

export const grantAccessPass = internalMutation({
  args: {
    ownerId: v.id("users"),
    stripeSessionId: v.string(),
    priceCents: v.number(),
    currency: v.string(),
    projectLimit: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("accessPasses")
      .withIndex("by_session", (q) => q.eq("stripeSessionId", args.stripeSessionId))
      .unique();
    if (existing) return existing._id;

    const now = Date.now();
    const passId = await ctx.db.insert("accessPasses", {
      ownerId: args.ownerId,
      kind: "builder-pass",
      priceCents: args.priceCents,
      currency: args.currency,
      projectLimit: args.projectLimit,
      projectsUsed: 0,
      stripeSessionId: args.stripeSessionId,
      purchasedAt: now,
    });
    await ctx.db.insert("auditEvents", {
      ownerId: args.ownerId,
      actorId: args.ownerId,
      action: "billing.pass.granted",
      targetType: "accessPass",
      targetId: passId,
      metadata: {
        stripeSessionId: args.stripeSessionId,
        projectLimit: args.projectLimit,
      },
      createdAt: now,
    });
    return passId;
  },
});

/**
 * Creates a Stripe Checkout Session for the one-time builder pass. The pass is
 * granted only after the session is verified server-side in `claimAccessPass`.
 */
export const createAccessCheckout = action({
  args: {},
  returns: v.union(
    v.object({ alreadyActive: v.literal(true), url: v.null() }),
    v.object({ alreadyActive: v.literal(false), url: v.string() }),
  ),
  handler: async (
    ctx,
  ): Promise<{ alreadyActive: true; url: null } | { alreadyActive: false; url: string }> => {
    const ownerId = await requireActionUserId(ctx);
    const status = await ctx.runQuery(internal.users.accessStatusForUser, { userId: ownerId });
    if (status.active) {
      return { alreadyActive: true as const, url: null };
    }

    const body = new URLSearchParams({
      mode: "payment",
      client_reference_id: ownerId,
      "metadata[ownerId]": ownerId,
      success_url: `${siteUrl()}/?claim={CHECKOUT_SESSION_ID}#studio`,
      cancel_url: `${siteUrl()}/#studio`,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": ACCESS_PASS.currency,
      "line_items[0][price_data][unit_amount]": String(ACCESS_PASS.priceCents),
      "line_items[0][price_data][product_data][name]": `New SaaS — ${ACCESS_PASS.label}`,
      "line_items[0][price_data][product_data][description]": `${ACCESS_PASS.projectLimit} deterministic project builds`,
    });

    const session = await stripeRequest<CheckoutSession>("/checkout/sessions", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!session.url) {
      throw new ConvexError({
        code: "CHECKOUT_FAILED",
        message: "Stripe did not return a checkout URL.",
      });
    }
    return { alreadyActive: false as const, url: session.url };
  },
});

/**
 * Verifies a completed Checkout Session with Stripe and grants the pass. Safe to
 * call repeatedly: the session id is unique per pass.
 */
export const claimAccessPass = action({
  args: { sessionId: v.string() },
  returns: v.object({
    granted: v.literal(true),
    alreadyGranted: v.boolean(),
    remainingProjects: v.number(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ granted: true; alreadyGranted: boolean; remainingProjects: number }> => {
    const ownerId = await requireActionUserId(ctx);
    const existing = await ctx.runQuery(internal.users.passBySession, {
      stripeSessionId: args.sessionId,
    });
    if (existing) {
      if (existing.ownerId !== ownerId) {
        throw new ConvexError({
          code: "PAYMENT_MISMATCH",
          message: "This payment belongs to a different account.",
        });
      }
      const status = await ctx.runQuery(internal.users.accessStatusForUser, { userId: ownerId });
      return { granted: true as const, alreadyGranted: true, remainingProjects: status.remainingProjects };
    }

    const session = await stripeRequest<CheckoutSession>(
      `/checkout/sessions/${encodeURIComponent(args.sessionId)}`,
    );

    if (session.payment_status !== "paid" || session.status !== "complete") {
      throw new ConvexError({
        code: "PAYMENT_NOT_COMPLETED",
        message: "This checkout has not completed yet. Finish the payment and try again.",
      });
    }
    if (session.client_reference_id !== ownerId) {
      throw new ConvexError({
        code: "PAYMENT_MISMATCH",
        message: "This payment belongs to a different account.",
      });
    }

    await ctx.runMutation(internal.users.grantAccessPass, {
      ownerId,
      stripeSessionId: args.sessionId,
      priceCents: session.amount_total ?? ACCESS_PASS.priceCents,
      currency: session.currency ?? ACCESS_PASS.currency,
      projectLimit: ACCESS_PASS.projectLimit,
    });

    const status = await ctx.runQuery(internal.users.accessStatusForUser, { userId: ownerId });
    return { granted: true as const, alreadyGranted: false, remainingProjects: status.remainingProjects };
  },
});

export const updateProfile = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const name = args.name.trim();
    if (name.length < 1 || name.length > 80) {
      throw new Error("Display name must be between 1 and 80 characters.");
    }
    await ctx.db.patch(userId, { name, updatedAt: Date.now() });
    return null;
  },
});
