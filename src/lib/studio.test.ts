import { describe, expect, it } from "vitest";
import { DEMO_PROJECT_SPEC, safeParseProjectSpec } from "@/lib/spec/schema";
import {
  STUDIO_PRESETS,
  applyPreset,
  formatPrice,
  specFromSearch,
  studioSearch,
} from "@/lib/studio";

describe("studio search params", () => {
  it("round-trips the editable spec fields", () => {
    const spec = {
      ...DEMO_PROJECT_SPEC,
      name: "invoice-pocket",
      description: "Simple invoicing for freelancers and studios.",
      audience: "smb" as const,
    };
    const parsed = specFromSearch(studioSearch(spec));
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe(spec.name);
    expect(parsed?.description).toBe(spec.description);
    expect(parsed?.audience).toBe("smb");
  });

  it("ignores links without studio params", () => {
    expect(specFromSearch("?utm_source=x")).toBeNull();
    expect(specFromSearch("")).toBeNull();
  });

  it("rejects values that fail the shared spec schema", () => {
    expect(specFromSearch("?name=a&description=short")).toBeNull();
  });

  it("falls back to the demo audience when the param is invalid", () => {
    const parsed = specFromSearch("?name=client-platform&description=A private client portal.");
    expect(parsed?.audience).toBe(DEMO_PROJECT_SPEC.audience);
  });
});

describe("studio presets", () => {
  it("produce valid specs", () => {
    for (const preset of STUDIO_PRESETS) {
      const next = applyPreset(DEMO_PROJECT_SPEC, preset);
      const parsed = safeParseProjectSpec(next);
      expect(parsed.success).toBe(true);
      expect(next.name).toBe(preset.name);
      expect(next.description).toBe(preset.description);
    }
  });
});

describe("formatPrice", () => {
  it("drops cents for whole-dollar prices", () => {
    expect(formatPrice(300, "usd")).toBe("$3");
  });

  it("keeps cents when present", () => {
    expect(formatPrice(350, "usd")).toBe("$3.50");
  });
});
