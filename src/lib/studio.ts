import { ConvexError } from "convex/values";
import { slugify } from "@/lib/spec/plan";
import {
  DEMO_PROJECT_SPEC,
  audienceSchema,
  safeParseProjectSpec,
  type ResolvedProjectSpec,
} from "@/lib/spec/schema";

export const STUDIO_DRAFT_KEY = "new-saas:studio-draft";

export type StudioIntent = "save" | "download";

export type StudioDraft = {
  spec: ResolvedProjectSpec;
  intent: StudioIntent;
};

export const STUDIO_PRESETS = [
  {
    id: "notes",
    label: "Notes app",
    name: "northstar-notes",
    description: "A focused note-taking SaaS for independent consultants.",
  },
  {
    id: "invoices",
    label: "Invoice tool",
    name: "invoice-pocket",
    description: "Simple invoicing and payment tracking for freelancers.",
  },
  {
    id: "portal",
    label: "Client portal",
    name: "client-platform",
    description: "A private client portal with files, updates, and invoices.",
  },
] as const;

export function specFromSearch(search: string): ResolvedProjectSpec | null {
  const params = new URLSearchParams(search);
  const name = params.get("name")?.trim();
  const description = params.get("description")?.trim();
  const audienceParam = params.get("audience")?.trim();
  if (!name && !description && !audienceParam) return null;

  const audience = audienceSchema.safeParse(audienceParam);
  const candidate = {
    ...DEMO_PROJECT_SPEC,
    name: name ?? DEMO_PROJECT_SPEC.name,
    description: description ?? DEMO_PROJECT_SPEC.description,
    ...(audience.success ? { audience: audience.data } : {}),
  };
  const parsed = safeParseProjectSpec(candidate);
  return parsed.success ? parsed.data : null;
}

export function studioSearch(spec: ResolvedProjectSpec): string {
  const params = new URLSearchParams();
  params.set("name", spec.name);
  params.set("description", spec.description);
  params.set("audience", spec.audience);
  return `?${params.toString()}`;
}

export function applyPreset(
  spec: ResolvedProjectSpec,
  preset: (typeof STUDIO_PRESETS)[number],
): ResolvedProjectSpec {
  const parsed = safeParseProjectSpec({
    ...spec,
    name: preset.name,
    description: preset.description,
  });
  return parsed.success ? parsed.data : spec;
}

export function writeStudioDraft(spec: ResolvedProjectSpec, intent: StudioIntent): void {
  try {
    window.sessionStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify({ spec, intent }));
  } catch {
    // Session storage can be unavailable in private modes; the flow still works.
  }
}

export function readStudioDraft(): StudioDraft | null {
  try {
    const raw = window.sessionStorage.getItem(STUDIO_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { spec?: unknown; intent?: unknown };
    const spec = safeParseProjectSpec(parsed.spec);
    if (!spec.success) return null;
    return {
      spec: spec.data,
      intent: parsed.intent === "download" ? "download" : "save",
    };
  } catch {
    return null;
  }
}

export function clearStudioDraft(): void {
  try {
    window.sessionStorage.removeItem(STUDIO_DRAFT_KEY);
  } catch {
    // Ignore.
  }
}

export function formatPrice(priceCents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: priceCents % 100 === 0 ? 0 : 2,
  }).format(priceCents / 100);
}

export function accessErrorCode(cause: unknown): string | null {
  if (cause instanceof ConvexError) {
    const data = cause.data;
    if (data && typeof data === "object" && "code" in data) {
      const code = (data as { code?: unknown }).code;
      if (typeof code === "string") return code;
    }
  }
  return null;
}

export function accessErrorMessage(cause: unknown): string {
  if (cause instanceof ConvexError) {
    const data = cause.data;
    if (data && typeof data === "object" && "message" in data) {
      const message = (data as { message?: unknown }).message;
      if (typeof message === "string") return message;
    }
  }
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

export async function downloadScaffold(spec: ResolvedProjectSpec): Promise<void> {
  const response = await fetch("/api/scaffold", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ spec }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: string; message?: string }
      | null;
    throw new Error(payload?.error ?? payload?.message ?? "Scaffold download failed.");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${slugify(spec.name) || "project"}-v0.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
