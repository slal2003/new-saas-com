"use client";

import { useEffect, useState } from "react";
import { KeyRound, Save, Trash2 } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCapabilities } from "@/lib/capabilities";
import { AI_PROVIDERS } from "./providers";
import { clearByokConfig, loadByokConfig, saveByokConfig, type ByokConfig } from "./byok";

export function AiSettingsCard() {
  const capabilities = getCapabilities();

  if (capabilities.data.mode !== "convex") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary" /> AI provider
          </CardTitle>
          <CardDescription>
            AI runs through Convex. Configure `NEXT_PUBLIC_CONVEX_URL` to manage keys.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return <ConvexAiSettings />;
}

function ConvexAiSettings() {
  const config = useQuery(api.ai.config);
  const [draft, setDraft] = useState<ByokConfig>({ apiKey: "", model: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (config) setDraft(loadByokConfig(config.provider));
  }, [config]);

  if (config === undefined) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary" /> AI provider
          </CardTitle>
          <CardDescription>Loading AI configuration…</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const provider = AI_PROVIDERS[config.provider];

  function save() {
    saveByokConfig(config!.provider, draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function clear() {
    clearByokConfig(config!.provider);
    setDraft({ apiKey: "", model: "" });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4 text-primary" /> AI provider
        </CardTitle>
        <CardDescription>{provider.label}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">{provider.note}</p>

        {config.keyMode === "byok" ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ai-key">API key</Label>
              <Input
                id="ai-key"
                type="password"
                autoComplete="off"
                value={draft.apiKey}
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
                placeholder="sk-or-…"
              />
              <p className="text-xs text-muted-foreground">
                Stored in this browser only. Sent with each request to the Convex proxy; never
                persisted server-side.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-model">Default model</Label>
              <Input
                id="ai-model"
                value={draft.model}
                onChange={(event) => setDraft({ ...draft, model: event.target.value })}
                placeholder="e.g. openai/gpt-4o-mini"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={save}>
                <Save className="size-3.5" /> Save
              </Button>
              <Button size="sm" variant="ghost" onClick={clear}>
                <Trash2 className="size-3.5" /> Clear
              </Button>
              {saved && <span className="text-xs text-muted-foreground">Saved.</span>}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Deployment key</p>
            <p className="mt-1">
              The key is set on the Convex deployment (`AI_KEY_MODE=server`) and is never sent to
              the browser.
            </p>
          </div>
        )}

        <p className="break-all text-[11px] text-muted-foreground">
          Base URL: <code className="rounded bg-muted px-1">{config.baseUrl}</code>
        </p>
      </CardContent>
    </Card>
  );
}
