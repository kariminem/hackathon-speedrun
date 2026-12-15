"use client";

import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Health = {
  defaultProvider: "anthropic" | "openai" | "mock";
  defaultModel: string;
  providers: {
    anthropic: { configured: boolean; model: string };
    openai: { configured: boolean; model: string; transcribe: string; tts: string };
    mock: { configured: true };
  };
  features: { transcription: string; tts: string };
  deepslate: { live: boolean; missing: string[] };
};

let cached: Promise<Health | null> | null = null;
export function fetchHealth(): Promise<Health | null> {
  cached ??= fetch("/api/health")
    .then((r) => (r.ok ? (r.json() as Promise<Health>) : null))
    .catch(() => null);
  return cached;
}

export function useHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let alive = true;
    fetchHealth().then((h) => alive && setHealth(h));
    return () => {
      alive = false;
    };
  }, []);
  return health;
}

// ---- Provider picker shared by pages ----------------------------------------

export type ProviderChoice = "auto" | "anthropic" | "openai" | "mock";

export function ProviderSelect({
  value,
  onChange,
  className,
}: {
  value: ProviderChoice;
  onChange: (p: ProviderChoice) => void;
  className?: string;
}) {
  const health = useHealth();
  const ok = (p: "anthropic" | "openai") => health?.providers[p].configured ?? false;
  return (
    <Select value={value} onValueChange={(v) => onChange(v as ProviderChoice)}>
      <SelectTrigger size="sm" className={cn("w-[150px]", className)} aria-label="AI provider">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="auto">Auto</SelectItem>
        <SelectItem value="anthropic" disabled={!ok("anthropic")}>
          Claude{!ok("anthropic") && " (no key)"}
        </SelectItem>
        <SelectItem value="openai" disabled={!ok("openai")}>
          OpenAI{!ok("openai") && " (no key)"}
        </SelectItem>
        <SelectItem value="mock">Mock</SelectItem>
      </SelectContent>
    </Select>
  );
}
