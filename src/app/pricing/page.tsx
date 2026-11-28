import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { PassCard } from "@/components/pricing/pass-card";
import { SiteFooter } from "@/components/site-footer";
import { Badge } from "@/components/ui/badge";

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <Badge variant="subtle">Stripe only</Badge>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            One low price, no subscription
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Preview every spec for free. A one-time pass keeps the tool honest and filters out
            drive-by signups, so only projects that ship get generated.
          </p>
        </div>

        <div className="mt-8">
          <PassCard />
        </div>

        <p className="mx-auto mt-6 max-w-xl text-center text-xs text-muted-foreground">
          Payments run through Stripe Checkout. Each pass is tied to your account and verified on
          return.
          <Link href="/setup" className="ml-1 text-primary hover:underline">
            See setup
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
