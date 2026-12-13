"use client";

import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { loadByokConfig } from "./byok";

export type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/**
 * Convex-mode only. In fixtures/demo mode there is no Convex client, so
 * render AI features behind a capabilities check.
 */
export function useAiConfig() {
  return useQuery(api.ai.config);
}

/**
 * Calls the Convex AI proxy. In BYOK mode the key is read from localStorage
 * and sent per request; it is never persisted or logged server-side.
 */
export function useAiChat() {
  const config = useQuery(api.ai.config);
  const chat = useAction(api.ai.chat);

  return async function ask(args: {
    messages: AiMessage[];
    model?: string;
    temperature?: number;
  }): Promise<{ content: string; model: string }> {
    if (!config) {
      throw new Error("AI is not configured on this deployment.");
    }

    const stored = loadByokConfig(config.provider);
    const model = (args.model ?? stored.model).trim();
    if (!model) {
      throw new Error("Choose a model before sending a request.");
    }

    if (config.keyMode === "byok" && !stored.apiKey.trim()) {
      throw new Error("Add your provider API key in AI settings.");
    }

    return await chat({
      messages: args.messages,
      model,
      temperature: args.temperature,
      apiKey: config.keyMode === "byok" ? stored.apiKey : undefined,
    });
  };
}
