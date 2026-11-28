"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  Check,
  CircleDollarSign,
  Copy,
  Download,
  FileJson2,
  KeyRound,
  Loader2,
  LockKeyhole,
  Save,
  UserRound,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppAuth } from "@/lib/auth/app-auth";
import { getCapabilities } from "@/lib/capabilities";
import { resolveProjectPlan, slugify } from "@/lib/spec/plan";
import {
  DEMO_PROJECT_SPEC,
  PROJECT_SPEC_SCHEMA_VERSION,
  deriveAuth,
  safeParseProjectSpec,
  type ProjectSpec,
  type ResolvedProjectSpec,
} from "@/lib/spec/schema";
import { toProjectYaml } from "@/lib/spec/yaml";
import {
  STUDIO_PRESETS,
  accessErrorCode,
  accessErrorMessage,
  applyPreset,
  clearStudioDraft,
  downloadScaffold,
  formatPrice,
  readStudioDraft,
  specFromSearch,
  studioSearch,
  writeStudioDraft,
  type StudioIntent,
} from "@/lib/studio";

const PENDING_CLAIM_KEY = "new-saas:studio-claim";

type StudioAccess = {
  paid: boolean;
  remaining: number;
  limit: number;
  priceCents: number;
  currency: string;
  label: string;
  loading: boolean;
};

type StudioProps = {
  authMode: "real" | "demo" | "unconfigured";
  canSave: boolean;
  canDownload: boolean;
  access: StudioAccess;
  claiming?: boolean;
  claimNotice?: string | null;
  claimError?: string | null;
  resumeError?: string | null;
  onFinish: (intent: StudioIntent, spec: ResolvedProjectSpec) => Promise<void>;
  onCheckout?: () => Promise<"redirected" | "active">;
};

export function SpecStudio() {
  const capabilities = getCapabilities();
  return capabilities.auth.mode === "real" ? <ConnectedStudio /> : <LocalStudio />;
}

function LocalStudio() {
  const capabilities = getCapabilities();
  const demo = capabilities.auth.mode === "demo";
  const access: StudioAccess = demo
    ? {
        paid: true,
        remaining: 3,
        limit: 3,
        priceCents: 0,
        currency: "usd",
        label: "Demo access",
        loading: false,
      }
    : {
        paid: false,
        remaining: 0,
        limit: 0,
        priceCents: 0,
        currency: "usd",
        label: "Builder pass",
        loading: false,
      };

  return (
    <StudioView
      authMode={demo ? "demo" : "unconfigured"}
      canSave={false}
      canDownload={demo}
      access={access}
      onFinish={async (intent, spec) => {
        if (intent === "save") throw new Error("Saving projects requires a Convex deployment.");
        await downloadScaffold(spec);
      }}
    />
  );
}

function ConnectedStudio() {
  const router = useRouter();
  const auth = useAppAuth();
  const accessStatus = useQuery(
    api.users.accessStatus,
    auth.status === "authenticated" ? {} : "skip",
  );
  const pricing = useQuery(api.users.accessPricing, {});
  const createCheckout = useAction(api.users.createAccessCheckout);
  const claimAccessPass = useAction(api.users.claimAccessPass);
  const createProject = useMutation(api.projects.createFromSpec);
  const [claiming, setClaiming] = useState(false);
  const [claimNotice, setClaimNotice] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const claimedRef = useRef(false);

  async function saveProject(spec: ResolvedProjectSpec) {
    await createProject({
      name: spec.name,
      slug: slugify(spec.name),
      description: spec.description,
      structure: spec.structure,
      auth: spec.auth,
      payments: spec.payments,
      templateVersion: spec.templateVersion,
      schemaVersion: PROJECT_SPEC_SCHEMA_VERSION,
      rawYaml: toProjectYaml(spec),
      spec,
    });
  }

  async function finish(intent: StudioIntent, spec: ResolvedProjectSpec) {
    writeStudioDraft(spec, intent);
    if (intent === "save") {
      await saveProject(spec);
      clearStudioDraft();
      router.push("/dashboard/projects?created=1");
      return;
    }
    await downloadScaffold(spec);
    clearStudioDraft();
  }

  useEffect(() => {
    if (auth.status !== "authenticated" || claimedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId =
      params.get("claim") ?? window.sessionStorage.getItem(PENDING_CLAIM_KEY);
    if (!sessionId) return;

    claimedRef.current = true;
    setClaiming(true);
    setClaimError(null);
    setResumeError(null);

    void (async () => {
      try {
        await claimAccessPass({ sessionId });
        window.sessionStorage.removeItem(PENDING_CLAIM_KEY);
        const url = new URL(window.location.href);
        url.searchParams.delete("claim");
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        setClaimNotice("Pass active. Finishing your project…");

        const draft = readStudioDraft();
        if (!draft) {
          setClaimNotice("Pass active. Click Save project or Download ZIP to finish.");
          return;
        }

        try {
          if (draft.intent === "save") {
            await saveProject(draft.spec);
            clearStudioDraft();
            router.push(
              `/dashboard/projects?created=${encodeURIComponent(slugify(draft.spec.name))}`,
            );
            return;
          }
          await downloadScaffold(draft.spec);
          clearStudioDraft();
          setClaimNotice("Pass active. Your ZIP is downloading.");
        } catch (cause) {
          setClaimNotice("Pass active.");
          setResumeError(accessErrorMessage(cause));
        }
      } catch (cause) {
        window.sessionStorage.setItem(PENDING_CLAIM_KEY, sessionId);
        setClaimError(accessErrorMessage(cause));
      } finally {
        setClaiming(false);
      }
    })();
  }, [auth.status, claimAccessPass, createProject, router]);

  const authed = auth.status === "authenticated";
  const access: StudioAccess = {
    paid: accessStatus?.paid ?? false,
    remaining: accessStatus?.remainingProjects ?? 0,
    limit: accessStatus?.projectLimit ?? pricing?.projectLimit ?? 0,
    priceCents: accessStatus?.priceCents ?? pricing?.priceCents ?? 0,
    currency: accessStatus?.currency ?? pricing?.currency ?? "usd",
    label: accessStatus?.label ?? pricing?.label ?? "Builder pass",
    loading: auth.status === "loading" || (authed && accessStatus === undefined),
  };

  return (
    <StudioView
      authMode="real"
      canSave
      canDownload
      access={access}
      claiming={claiming}
      claimNotice={claimNotice}
      claimError={claimError}
      resumeError={resumeError}
      onFinish={finish}
      onCheckout={async () => {
        const result = await createCheckout({});
        if (result.alreadyActive || !result.url) return "active";
        window.location.assign(result.url);
        return "redirected";
      }}
    />
  );
}

function StudioView({
  authMode,
  canSave,
  canDownload,
  access,
  claiming = false,
  claimNotice = null,
  claimError = null,
  resumeError = null,
  onFinish,
  onCheckout,
}: StudioProps) {
  const auth = useAppAuth();
  const [spec, setSpec] = useState<ResolvedProjectSpec>(DEMO_PROJECT_SPEC);
  const [hydrated, setHydrated] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"plan" | "yaml">("plan");
  const [gate, setGate] = useState<"none" | "auth" | "paywall">("none");
  const [pendingIntent, setPendingIntent] = useState<StudioIntent | null>(null);
  const [formMode, setFormMode] = useState<"signup" | "signin">("signup");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<null | StudioIntent | "checkout" | "auth">(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const draft = readStudioDraft();
    const fromUrl = specFromSearch(window.location.search);
    const next = draft?.spec ?? fromUrl;
    if (next) setSpec(next);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !dirty) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("claim")) return;
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${studioSearch(spec)}${window.location.hash}`,
    );
  }, [spec, hydrated, dirty]);

  const validation = useMemo(() => safeParseProjectSpec(spec), [spec]);
  const validSpec = validation.success ? validation.data : null;
  const issues = validation.success ? [] : validation.issues;
  const plan = validSpec ? resolveProjectPlan(validSpec) : null;
  const yaml = validSpec ? toProjectYaml(validSpec) : "";
  const renderable = plan?.renderable ?? false;

  function update(updates: Partial<ResolvedProjectSpec>) {
    setSpec({ ...spec, ...updates });
    setDirty(true);
    setError(null);
  }

  function changeAudience(value: string) {
    const audience = value as ProjectSpec["audience"];
    setSpec({ ...spec, audience, auth: deriveAuth(audience) });
    setDirty(true);
    setError(null);
  }

  async function run(intent: StudioIntent) {
    if (!validSpec) return;
    setError(null);
    setBusy(intent);
    try {
      await onFinish(intent, validSpec);
    } catch (cause) {
      const code = accessErrorCode(cause);
      if (code === "PAYMENT_REQUIRED" || code === "PROJECT_LIMIT_REACHED") {
        writeStudioDraft(validSpec, intent);
        setPendingIntent(intent);
        setGate("paywall");
      }
      setError(accessErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  function start(intent: StudioIntent) {
    if (!validSpec || busy !== null || claiming) return;
    if (authMode === "unconfigured") {
      setError("Auth is not configured. Preview only.");
      return;
    }
    if (intent === "save" && !canSave) {
      setError("Saving requires a Convex deployment.");
      return;
    }
    if (intent === "download" && !canDownload) {
      setError("Downloads are disabled until the app is configured.");
      return;
    }

    if (authMode === "real") {
      if (auth.status === "loading") return;
      if (auth.status !== "authenticated") {
        writeStudioDraft(validSpec, intent);
        setPendingIntent(intent);
        setGate("auth");
        return;
      }
      if (access.loading) return;
      if (!access.paid || access.remaining === 0) {
        writeStudioDraft(validSpec, intent);
        setPendingIntent(intent);
        setGate("paywall");
        return;
      }
    }

    void run(intent);
  }

  useEffect(() => {
    if (gate === "none" || authMode !== "real" || claiming) return;
    if (auth.status !== "authenticated" || access.loading) return;
    if (access.paid && access.remaining > 0) {
      setGate("none");
      if (gate === "auth" && pendingIntent) {
        const intent = pendingIntent;
        setPendingIntent(null);
        void run(intent);
      }
      return;
    }
    if (gate === "auth") setGate("paywall");
  }, [
    gate,
    authMode,
    auth.status,
    access.loading,
    access.paid,
    access.remaining,
    pendingIntent,
    claiming,
  ]);

  useEffect(() => {
    if (authMode !== "real" || auth.status !== "unauthenticated") return;
    const params = new URLSearchParams(window.location.search);
    const pendingClaim =
      params.has("claim") || Boolean(window.sessionStorage.getItem(PENDING_CLAIM_KEY));
    if (pendingClaim) setGate("auth");
  }, [authMode, auth.status]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy("auth");
    const result =
      formMode === "signup"
        ? await auth.signUp(username, password)
        : await auth.signIn(username, password);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPassword("");
  }

  async function startCheckout() {
    if (!onCheckout || !validSpec) return;
    setError(null);
    setBusy("checkout");
    if (pendingIntent) writeStudioDraft(validSpec, pendingIntent);
    try {
      const result = await onCheckout();
      if (result === "active") {
        setGate("none");
        if (pendingIntent) {
          const intent = pendingIntent;
          setPendingIntent(null);
          void run(intent);
        }
      }
    } catch (cause) {
      setError(accessErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!validSpec) return;
    try {
      const url = `${window.location.origin}${window.location.pathname}${studioSearch(validSpec)}#studio`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy the link.");
    }
  }

  const price = formatPrice(access.priceCents, access.currency);
  const summary =
    authMode === "unconfigured"
      ? "Preview only. Auth and billing are not configured."
      : authMode === "demo"
        ? "Demo access — downloads work locally; nothing is provisioned."
        : access.paid
          ? access.remaining > 0
            ? `${access.remaining} of ${access.limit} builds left on your ${access.label.toLowerCase()}.`
            : `All ${access.limit} builds used — get another pass to keep going.`
          : `Free preview. A ${price} one-time ${access.label.toLowerCase()} unlocks saving and downloads.`;

  return (
    <Card id="studio" className="overflow-hidden border-border/80 shadow-xl">
      <CardHeader className="flex-row items-center justify-between gap-3 border-b border-border/70 bg-muted/40 py-3">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <FileJson2 className="size-3.5" />
          </span>
          <div>
            <p className="text-xs font-semibold">Spec studio</p>
            <p className="text-[10px] text-muted-foreground">live · validated · deterministic</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {claiming && (
            <Badge variant="outline" className="gap-1 text-[10px] text-primary">
              <Loader2 className="size-3 animate-spin" /> activating
            </Badge>
          )}
          <Badge variant="outline" className="text-[10px]">
            free preview
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
          <div className="space-y-1">
            <Label htmlFor="studio-name" className="text-[11px] text-muted-foreground">
              Project name
            </Label>
            <Input
              id="studio-name"
              className="h-8 text-xs"
              value={spec.name}
              onChange={(event) => update({ name: event.target.value })}
              placeholder="northstar-notes"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="studio-audience" className="text-[11px] text-muted-foreground">
              Audience
            </Label>
            <select
              id="studio-audience"
              value={spec.audience}
              onChange={(event) => changeAudience(event.target.value)}
              className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <option value="individuals">Individuals</option>
              <option value="smb">Small business</option>
              <option value="business">Business (Clerk)</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="studio-description" className="text-[11px] text-muted-foreground">
            What are you building?
          </Label>
          <Textarea
            id="studio-description"
            className="min-h-14 text-xs"
            rows={2}
            value={spec.description}
            onChange={(event) => update({ description: event.target.value })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STUDIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSpec(applyPreset(spec, preset));
                setDirty(true);
                setError(null);
              }}
              className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant={tab === "plan" ? "default" : "outline"}
              className="h-6 px-2 text-[10px]"
              onClick={() => setTab("plan")}
            >
              Plan
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "yaml" ? "default" : "outline"}
              className="h-6 px-2 text-[10px]"
              onClick={() => setTab("yaml")}
            >
              YAML
            </Button>
          </div>
          <span className="text-[10px] text-muted-foreground">
            {issues.length > 0
              ? `${issues.length} issue${issues.length === 1 ? "" : "s"}`
              : "valid · resolved"}
          </span>
        </div>

        <div className="min-h-36">
          {tab === "yaml" ? (
            <pre className="max-h-40 overflow-auto rounded-lg border border-border bg-background p-2 text-[10px] leading-relaxed text-muted-foreground">
              {yaml || "# Fix the spec to render project.yaml"}
            </pre>
          ) : plan && validSpec ? (
            <div className="space-y-2 rounded-lg border border-border bg-background p-2.5">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={renderable ? "success" : "destructive"} className="text-[10px]">
                  {renderable ? "renderable" : "blocked"}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {plan.auth.provider}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {plan.payments}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  v{plan.template.version}
                </Badge>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[
                  { label: "modules", value: plan.modules.length },
                  { label: "env vars", value: plan.envVars.length },
                  { label: "infra steps", value: plan.infra.length },
                ].map((item) => (
                  <div key={item.label} className="rounded-md border border-border p-1.5">
                    <p className="text-xs font-semibold">{item.value}</p>
                    <p className="text-[9px] uppercase tracking-wide text-muted-foreground">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {plan.modules.map((module) => (
                  <Badge key={module} variant="subtle" className="text-[10px]">
                    {module}
                  </Badge>
                ))}
              </div>
              {plan.blockers.length > 0 && (
                <p className="text-[10px] text-destructive">{plan.blockers[0]}</p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Fix the spec to resolve a plan.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            onClick={() => start("save")}
            disabled={!renderable || busy !== null || claiming || access.loading}
          >
            {busy === "save" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            Save project
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => start("download")}
            disabled={!renderable || busy !== null || claiming || access.loading}
          >
            {busy === "download" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Download className="size-3.5" />
            )}
            Download ZIP
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto h-8 px-2 text-[11px]"
            onClick={() => void copyLink()}
            disabled={!validSpec}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Copied" : "Share"}
          </Button>
        </div>

        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <LockKeyhole className="mt-0.5 size-3.5 shrink-0 text-primary" />
          {summary}
        </p>

        {claimNotice && (
          <p className="rounded-md border border-primary/30 bg-primary/5 p-2 text-[11px] text-primary">
            {claimNotice}
          </p>
        )}

        {claimError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-[11px] text-destructive">
            Payment received, but activation failed: {claimError} Refresh to retry.
          </p>
        )}

        {resumeError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-[11px] text-destructive">
            {resumeError}
          </p>
        )}

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-[11px] text-destructive">
            {error}
          </p>
        )}

        {gate === "auth" && authMode === "real" && (
          <form
            onSubmit={handleAuth}
            className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3"
          >
            <p className="text-xs font-semibold">
              {formMode === "signup" ? "Create an account" : "Sign in"} to{" "}
              {pendingIntent === "download"
                ? "download this project"
                : pendingIntent === "save"
                  ? "save this project"
                  : "activate your pass"}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
                <Input
                  className="h-8 pl-7 text-xs"
                  placeholder="username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </div>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
                <Input
                  className="h-8 pl-7 text-xs"
                  type="password"
                  placeholder="password"
                  autoComplete={formMode === "signup" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy !== null}>
                {busy === "auth" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LockKeyhole className="size-3.5" />
                )}
                {formMode === "signup" ? "Create account" : "Sign in"}
              </Button>
              <button
                type="button"
                className="text-[11px] text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setFormMode(formMode === "signup" ? "signin" : "signup");
                  setError(null);
                }}
              >
                {formMode === "signup" ? "I already have an account" : "Create an account"}
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              {pendingIntent
                ? "No password reset emails in v0. Username and password only."
                : "Use the account you paid with. The pass is tied to it."}
            </p>
          </form>
        )}

        {gate === "paywall" && (
          <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold">
                {access.label} — {price}
              </p>
              <Badge variant="outline" className="text-[10px]">
                one-time
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {access.limit} deterministic project builds. Re-download any saved project. No
              subscription.
              {access.paid && access.remaining === 0 ? " Your current pass is fully used." : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs"
                onClick={() => void startCheckout()}
                disabled={busy !== null || !onCheckout}
              >
                {busy === "checkout" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CircleDollarSign className="size-3.5" />
                )}
                Get the pass
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs"
                onClick={() => setGate("none")}
              >
                Not now
              </Button>
              <Link href="/pricing" className="text-[11px] text-muted-foreground hover:text-foreground">
                Details
              </Link>
            </div>
            {!onCheckout && (
              <p className="text-[10px] text-muted-foreground">
                Checkout is not configured on this deployment.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
