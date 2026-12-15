"use client";

import { Loader2, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";

/** Big round mic button with pulse rings scaled by the live input level. */
export function MicButton({
  recording,
  busy,
  level = 0,
  onClick,
  disabled,
  size = "lg",
}: {
  recording: boolean;
  busy?: boolean;
  level?: number;
  onClick: () => void;
  disabled?: boolean;
  size?: "md" | "lg";
}) {
  const dim = size === "lg" ? "size-24" : "size-16";
  return (
    <div className="relative flex items-center justify-center">
      {recording && (
        <>
          <span className={cn("animate-pulse-ring absolute rounded-full bg-[#eb6263]/30", dim)} />
          <span
            className={cn("absolute rounded-full bg-[#eb6263]/20 transition-transform duration-75", dim)}
            style={{ transform: `scale(${1 + level * 0.8})` }}
          />
        </>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || busy}
        aria-label={recording ? "Stop recording" : "Start recording"}
        className={cn(
          "focus-visible:ring-ring/50 relative z-10 flex items-center justify-center rounded-full shadow-lg transition-all focus-visible:ring-4 focus-visible:outline-none disabled:opacity-50",
          dim,
          recording
            ? "bg-[#eb6263] text-white"
            : "bg-gradient-to-br from-[#338ced] to-[#00a888] text-white hover:scale-105",
        )}
      >
        {busy ? (
          <Loader2 className="size-8 animate-spin" />
        ) : recording ? (
          <Square className="size-7 fill-current" />
        ) : (
          <Mic className="size-9" />
        )}
      </button>
    </div>
  );
}

export function AudioBars({ levels, active, className }: { levels: number[]; active: boolean; className?: string }) {
  return (
    <div className={cn("flex h-12 items-center justify-center gap-[3px]", className)} aria-hidden>
      {levels.map((v, i) => (
        <span
          key={i}
          className={cn("w-1 rounded-full transition-[height] duration-75", active ? "bg-[#338ced]" : "bg-muted")}
          style={{ height: `${Math.max(8, Math.min(100, (active ? v : 0) * 140))}%` }}
        />
      ))}
    </div>
  );
}
