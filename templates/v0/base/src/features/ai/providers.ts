export type AiProvider = "openrouter" | "moat";
export type AiKeyMode = "byok" | "server";

/**
 * Provider policy for this template:
 * - Customers bring an OpenRouter key (`openrouter` + `byok`).
 * - The owner runs CommandCode Moat on a deployment key (`moat` + `server`).
 *
 * Both speak the OpenAI chat-completions protocol, so the code path is
 * identical; only the base URL, key source, and model ids differ.
 *
 * Moat gotcha: https://api.commandcode.ai/inference/v1 requires a Moat
 * membership. Command Code's https://api.commandcode.ai/provider/v1 accepts
 * any Command Code API key; set COMMANDCODE_BASE_URL to use it.
 */
export const AI_PROVIDERS: Record<
  AiProvider,
  { label: string; note: string }
> = {
  openrouter: {
    label: "OpenRouter",
    note: "Bring your own OpenRouter key. The key stays in this browser and is sent with each request.",
  },
  moat: {
    label: "CommandCode Moat",
    note: "Owner path. The deployment holds the key; nothing is stored in the browser.",
  },
};
