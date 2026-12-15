"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import type { ProviderChoice } from "@/components/provider-badge";

export type ChatMeta = { provider?: string; model?: string };
export type AiMessage = UIMessage<ChatMeta>;

export const messageText = (m: AiMessage) =>
  m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

/**
 * useChat wired to /api/chat with provider + system prompt sent on every request.
 *   const chat = useAiChat({ provider, system, onAssistantText: (t) => speak(t) });
 *   chat.send("Hello");
 */
export function useAiChat({
  provider = "auto",
  system,
  onAssistantText,
}: {
  provider?: ProviderChoice;
  system?: string;
  onAssistantText?: (text: string, message: AiMessage) => void;
} = {}) {
  const cbRef = useRef(onAssistantText);
  useEffect(() => {
    cbRef.current = onAssistantText;
  });
  const transport = useMemo(() => new DefaultChatTransport<AiMessage>({ api: "/api/chat" }), []);

  const chat = useChat<AiMessage>({
    transport,
    onError: (err) => toast.error(err.message || "Chat request failed"),
    onFinish: ({ message, isError, isAbort }) => {
      if (isError || isAbort) return;
      const text = messageText(message);
      if (text) cbRef.current?.(text, message);
    },
  });

  const body = useMemo(() => ({ provider, ...(system ? { system } : {}) }), [provider, system]);

  const send = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      void chat.sendMessage({ text }, { body });
    },
    [chat, body],
  );

  const regenerate = useCallback(() => void chat.regenerate({ body }), [chat, body]);
  const busy = chat.status === "submitted" || chat.status === "streaming";

  return { ...chat, send, regenerate, busy };
}
