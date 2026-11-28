"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useAction, useQuery } from "convex/react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppAuth } from "@/lib/auth/app-auth";
import { getCapabilities } from "@/lib/capabilities";
import { accessErrorMessage, formatPrice } from "@/lib/studio";

const DEMO_PRICE_CENTS = 300;

const FEATURES = [
  "3 deterministic project builds",
  "Re-download saved projects anytime",
  "No subscription or seat minimum",
  "Stripe Checkout, one-time payment",
] as const;

function PassFrame({
  price,
  description,
  action,
}: {
  price: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <Card className="mx-auto max-w-md border-primary/50">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Builder pass</CardTitle>
          <Badge>One-time</Badge>
        </div>
        <p className="text-3xl font-bold">
          {price}
          <span className="text-sm font-normal text-muted-foreground"> once</span>
        </p>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-1.5">
          {FEATURES.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
              {feature}
            </li>
          ))}
        </ul>
        {action}
      </CardContent>
    </Card>
  );
}

export function PassCard() {
  const capabilities = getCapabilities();
  return capabilities.auth.mode === "real" ? (
    <ConnectedPassCard />
  ) : (
    <DemoPassCard demo={capabilities.auth.mode === "demo"} />
  );
}

function ConnectedPassCard() {
  const auth = useAppAuth();
  const pricing = useQuery(api.users.accessPricing, {});
  const access = useQuery(
    api.users.accessStatus,
    auth.status === "authenticated" ? {} : "skip",
  );
  const createCheckout = useAction(api.users.createAccessCheckout);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const price = pricing ? formatPrice(pricing.priceCents, pricing.currency) : "…";
  const limit = pricing?.projectLimit ?? 3;

  async function checkout() {
    setPending(true);
    setError(null);
    try {
      const result = await createCheckout({});
      if (result.alreadyActive) {
        window.location.assign("/projects/new");
        return;
      }
      if (result.url) window.location.assign(result.url);
    } catch (cause) {
      setError(accessErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  let action: ReactNode;
  if (auth.status !== "authenticated") {
    action = (
      <Button className="w-full" asChild>
        <Link href="/sign-in">Sign in to buy</Link>
      </Button>
    );
  } else if (access?.paid && access.remainingProjects > 0) {
    action = (
      <Button className="w-full" asChild>
        <Link href="/projects/new">
          You have {access.remainingProjects} build{access.remainingProjects === 1 ? "" : "s"} left
        </Link>
      </Button>
    );
  } else {
    action = (
      <Button className="w-full" onClick={() => void checkout()} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {access?.paid ? "Buy another pass" : "Get the pass"}
      </Button>
    );
  }

  return (
    <PassFrame
      price={price}
      description={`One payment for ${limit} project builds. The preview stays free.`}
      action={
        <div className="space-y-2">
          {action}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      }
    />
  );
}

function DemoPassCard({ demo }: { demo: boolean }) {
  return (
    <PassFrame
      price={formatPrice(DEMO_PRICE_CENTS, "usd")}
      description="One payment for 3 project builds. The preview stays free."
      action={
        <Button className="w-full" variant="outline" disabled>
          {demo ? "Checkout disabled in demo billing" : "Checkout not configured"}
        </Button>
      }
    />
  );
}
