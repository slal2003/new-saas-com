import { AiSettingsCard } from "@/features/ai/settings-card";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure the AI provider used by this deployment.
        </p>
      </div>
      <AiSettingsCard />
    </div>
  );
}
