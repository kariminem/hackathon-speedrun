"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type Health = {
  defaultProvider: "anthropic" | "openai" | "mock";
  defaultModel: string;
  providers: {
    anthropic: { configured: boolean; model: string };
    openai: { configured: boolean; model: string; transcribe: string; tts: string };
    mock: { configured: true };
  };
  features: { transcription: string; tts: string; mcp: boolean };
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

const LABEL = { anthropic: "Claude", openai: "OpenAI", mock: "Mock mode" } as const;

export function ProviderBadge({ className }: { className?: string }) {
  const health = useHealth();
  if (!health) return <Badge variant="outline" className={cn("animate-pulse", className)}>checking AI…</Badge>;
  const p = health.defaultProvider;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn("gap-1.5 font-normal", className)}>
          <span className={cn("size-1.5 rounded-full", p === "mock" ? "bg-[#d28e05]" : "bg-[#53c556]")} />
          {LABEL[p]}
          <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">{health.defaultModel}</span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        {p === "mock"
          ? "No API key found: everything runs on realistic mock data. Add keys to .env.local and restart."
          : `Default provider. Anthropic: ${health.providers.anthropic.configured ? "✓" : "✗"} · OpenAI: ${health.providers.openai.configured ? "✓" : "✗"}`}
      </TooltipContent>
    </Tooltip>
  );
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
