export type ChatTurn = { role: "user" | "assistant"; content: string };

export type StreamEvent = { type: "text"; delta: string } | { type: "reasoning"; delta: string };

export type ChatInput = {
  system?: string;
  messages: ChatTurn[];
  signal?: AbortSignal;
};

/**
 * Accepts either AI SDK UIMessages ({ role, parts: [{ type: "text", text }] })
 * or plain { role, content } objects (handy for curl), and returns clean turns
 * that every provider accepts: non-empty, starting with a user turn.
 */
export function toTurns(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const msg = m as { role?: unknown; content?: unknown; parts?: unknown };
    if (msg.role !== "user" && msg.role !== "assistant") continue;
    let text = "";
    if (typeof msg.content === "string") text = msg.content;
    else if (Array.isArray(msg.parts)) {
      text = msg.parts
        .filter(
          (p): p is { type: "text"; text: string } =>
            !!p && typeof p === "object" && p.type === "text" && typeof p.text === "string",
        )
        .map((p) => p.text)
        .join("");
    }
    if (text.trim()) turns.push({ role: msg.role, content: text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}
