"use client";

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** Markdown for LLM output: GFM tables, lists, code. Styled without a typography plugin. */
export const Markdown = memo(function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed break-words", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h3 className="text-base font-semibold" {...p} />,
          h2: (p) => <h3 className="text-base font-semibold" {...p} />,
          h3: (p) => <h4 className="font-semibold" {...p} />,
          ul: (p) => <ul className="ml-5 list-disc space-y-1" {...p} />,
          ol: (p) => <ol className="ml-5 list-decimal space-y-1" {...p} />,
          a: (p) => <a className="text-[#338ced] underline underline-offset-2" target="_blank" rel="noreferrer" {...p} />,
          code: ({ className, ...p }) => (
            <code className={cn("rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]", className)} {...p} />
          ),
          pre: (p) => <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs [&_code]:bg-transparent [&_code]:p-0" {...p} />,
          table: (p) => (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-xs" {...p} />
            </div>
          ),
          th: (p) => <th className="border-b bg-muted/50 px-3 py-1.5 font-medium" {...p} />,
          td: (p) => <td className="border-b px-3 py-1.5 tabular-nums last:border-0" {...p} />,
          blockquote: (p) => <blockquote className="border-l-2 pl-3 text-muted-foreground" {...p} />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
