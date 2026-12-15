"use client";

import { Check, ChevronRight, CircleDashed, Frown, Meh, Smile, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { CallSummary, Field } from "@/lib/scenarios";
import { cn } from "@/lib/utils";

/** The pieces shared by the Live call page and the Calls page. */

export type Line = { key: string; who: "caller" | "agent" | "note"; text: string; interrupted?: boolean };

export function Transcript({
  lines,
  agentName = "Agent",
  follow,
}: {
  lines: Line[];
  agentName?: string;
  follow?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = lines.reduce((n, l) => n + l.text.length, 0);
  useEffect(() => {
    if (follow) box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [follow, size]);

  return (
    <div
      ref={box}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1"
      aria-live={follow ? "polite" : undefined}
    >
      {lines.map((l) =>
        l.who === "note" ? (
          <p key={l.key} className="text-muted-foreground mx-auto max-w-[90%] text-center text-xs wrap-anywhere">
            {l.text}
          </p>
        ) : (
          <div key={l.key} className={cn("flex max-w-[85%] flex-col gap-1", l.who === "caller" && "ml-auto items-end")}>
            <span className="text-muted-foreground text-[11px]">{l.who === "caller" ? "Caller" : agentName}</span>
            <p
              className={cn(
                "rounded-2xl px-3.5 py-2 text-sm leading-relaxed wrap-anywhere",
                l.who === "caller" ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-muted rounded-tl-sm",
              )}
            >
              {l.text}
            </p>
            {l.interrupted && <span className="text-muted-foreground text-[11px]">interrupted by the caller</span>}
          </div>
        ),
      )}
    </div>
  );
}

/** The form that fills itself in. A value flashes when it arrives or changes. */
export function Details({ fields, values }: { fields: Field[]; values: Record<string, string> }) {
  const known = new Set(fields.map((f) => f.key));
  const extra = Object.keys(values)
    .filter((k) => !known.has(k))
    .map((k) => ({ key: k, label: k.replaceAll("_", " ") }));
  return (
    <dl className="space-y-2">
      {[...fields, ...extra].map((f) => {
        const value = values[f.key];
        return (
          <div key={f.key} className="flex items-start gap-2.5 rounded-lg border px-3 py-2">
            {value ? (
              <Check className="text-delta-up mt-0.5 size-4 shrink-0" aria-label="known" />
            ) : (
              <CircleDashed className="text-muted-foreground/60 mt-0.5 size-4 shrink-0" aria-label="still missing" />
            )}
            <div className="min-w-0">
              <dt className="text-muted-foreground text-xs first-letter:uppercase">{f.label}</dt>
              <dd
                key={value ?? ""}
                className={cn("text-sm wrap-anywhere", value ? "animate-filled font-medium" : "text-muted-foreground")}
              >
                {value ?? "not yet"}
              </dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
}

export type ActionItem = { key: string; title: string; name: string; input: unknown; result?: unknown; ms?: number };

export function Actions({ items, empty }: { items: ActionItem[]; empty: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((t) => {
        const failed = typeof t.result === "object" && t.result !== null && "error" in t.result;
        return (
          <li key={t.key} className="rounded-lg border">
            <button
              type="button"
              onClick={() => setOpen(open === t.key ? null : t.key)}
              aria-expanded={open === t.key}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
            >
              <Wrench className="size-3.5 shrink-0 text-[#e76624]" />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className={cn("text-xs", failed ? "text-delta-down" : "text-muted-foreground")}>
                {t.result === undefined ? "working…" : failed ? "failed" : t.ms !== undefined ? `${t.ms} ms` : ""}
              </span>
              <ChevronRight
                className={cn("text-muted-foreground size-3.5 transition-transform", open === t.key && "rotate-90")}
              />
            </button>
            {open === t.key && (
              <pre className="bg-muted/30 max-h-60 overflow-auto border-t px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                {`${t.name}(${JSON.stringify(t.input, null, 2)})\n\n→ ${JSON.stringify(t.result ?? null, null, 2)}`}
              </pre>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const MOOD = {
  positive: { icon: Smile, label: "Happy caller" },
  neutral: { icon: Meh, label: "Neutral caller" },
  negative: { icon: Frown, label: "Unhappy caller" },
};

export function Summary({ summary }: { summary: CallSummary }) {
  const mood = summary.mood && MOOD[summary.mood];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {summary.topic && <Badge className="max-w-full truncate">{summary.topic}</Badge>}
        {mood && (
          <Badge variant="outline">
            <mood.icon /> {mood.label}
          </Badge>
        )}
        {summary.resolved !== null && <Badge variant="outline">{summary.resolved ? "Solved" : "Not solved yet"}</Badge>}
      </div>
      <p className="text-sm leading-relaxed">{summary.summary}</p>
      {summary.next_steps.length > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 text-xs">Next steps</p>
          <ul className="ml-4 list-disc space-y-0.5 text-sm">
            {summary.next_steps.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
