"use client";

import { Bot, Brain, ChevronRight, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Markdown } from "@/components/markdown";
import { cn } from "@/lib/utils";
import type { AiMessage } from "./use-ai-chat";

function Reasoning({ text, streaming }: { text: string; streaming: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-dashed bg-muted/30 text-xs text-muted-foreground">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1.5 px-3 py-1.5">
        <Brain className={cn("size-3.5", streaming && "animate-pulse")} />
        <span>{streaming ? "Thinking…" : "Reasoning"}</span>
        <ChevronRight className={cn("ml-auto size-3.5 transition-transform", open && "rotate-90")} />
      </button>
      {open && <p className="px-3 pb-2 whitespace-pre-wrap">{text}</p>}
    </div>
  );
}

export function ChatMessages({
  messages,
  status,
  empty,
  className,
}: {
  messages: AiMessage[];
  status: string;
  empty?: React.ReactNode;
  className?: string;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1];
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, last?.parts.length, status]);

  if (!messages.length) return <div className={cn("flex flex-1 items-center justify-center", className)}>{empty}</div>;

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {messages.map((m, idx) => {
        const isUser = m.role === "user";
        const isLast = idx === messages.length - 1;
        const streaming = isLast && status === "streaming" && !isUser;
        return (
          <div key={m.id} className={cn("flex gap-3", isUser && "flex-row-reverse")}>
            <div
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full",
                isUser ? "bg-primary text-primary-foreground" : "bg-gradient-to-br from-[#338ced] to-[#00a888] text-white",
              )}
            >
              {isUser ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
            </div>
            <div className={cn("flex max-w-[85%] min-w-0 flex-col gap-2", isUser && "items-end")}>
              {m.parts.map((part, i) => {
                if (part.type === "reasoning" && part.text.trim())
                  return <Reasoning key={i} text={part.text} streaming={streaming && part.state === "streaming"} />;
                if (part.type === "text")
                  return isUser ? (
                    <div key={i} className="rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                      {part.text}
                    </div>
                  ) : (
                    <div key={i} className="min-w-0">
                      <Markdown>{part.text}</Markdown>
                      {streaming && part.state === "streaming" && <span className="animate-caret ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 bg-foreground/70" />}
                    </div>
                  );
                return null;
              })}
              {!isUser && m.metadata?.model && !streaming && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  {m.metadata.provider} · {m.metadata.model}
                </span>
              )}
            </div>
          </div>
        );
      })}
      {status === "submitted" && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <div className="flex size-7 items-center justify-center rounded-full bg-muted">
            <Bot className="size-3.5" />
          </div>
          <span className="flex gap-1">
            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
            <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
          </span>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
