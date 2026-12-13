import type { AiProvider } from "./providers";

export type ByokConfig = {
  apiKey: string;
  model: string;
};

const EMPTY: ByokConfig = { apiKey: "", model: "" };

function storageKey(provider: AiProvider): string {
  return `ai.byok.${provider}`;
}

export function loadByokConfig(provider: AiProvider): ByokConfig {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(storageKey(provider));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<ByokConfig>;
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
    };
  } catch {
    return EMPTY;
  }
}

export function saveByokConfig(provider: AiProvider, config: ByokConfig): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(provider), JSON.stringify(config));
}

export function clearByokConfig(provider: AiProvider): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(storageKey(provider));
}

export function hasByokKey(provider: AiProvider): boolean {
  return loadByokConfig(provider).apiKey.trim().length > 0;
}
