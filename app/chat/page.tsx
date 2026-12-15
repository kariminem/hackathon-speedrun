"use client";

import { RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatMessages } from "@/components/chat/chat-messages";
import { useAiChat } from "@/components/chat/use-ai-chat";
import { ProviderSelect, type ProviderChoice } from "@/components/provider-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** System-prompt presets: one per likely challenge. Edit freely. */
const PERSONAS = {
  energy: {
    label: "Energy advisor",
    system:
      "You are an expert renewable-energy advisor for German homeowners (solar PV, batteries, heat pumps, wallboxes). " +
      "Give concrete numbers (kWp, kWh, €, payback years), state assumptions briefly, use short markdown tables when comparing.",
  },
  receptionist: {
    label: "Voice receptionist",
    system:
      "You are a phone receptionist AI for a solar installer. Keep every reply under 2 short sentences, sound natural when read aloud, " +
      "ask one question at a time, and collect name, address, roof type, and a callback time. Reply in the caller's language.",
  },
  analyst: {
    label: "Data analyst",
    system:
      "You are a data analyst for an energy company. When given data, find the 3 most important insights and suggest one action. Use bullet points.",
  },
  engineer: {
    label: "Hackathon engineer",
    system:
      "You are a senior full-stack engineer pairing at a 2.5-hour hackathon. Be pragmatic: suggest the smallest thing that demos well. " +
      "Stack: Next.js 16 App Router, TypeScript, Tailwind, shadcn/ui, Claude + OpenAI SDKs.",
  },
} as const;
type PersonaKey = keyof typeof PERSONAS;

const SUGGESTIONS = [
  "Size a solar + battery system for a 4,500 kWh household in Berlin with a 45 m² south roof.",
  "Heat pump or gas boiler for a 140 m² house from 1998? Compare 10-year costs.",
  "Write a 30-second phone script for booking a site visit, in German.",
  "Give me 3 hackathon ideas that combine voice AI and solar installers.",
];

export default function ChatPage() {
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [persona, setPersona] = useState<PersonaKey>("energy");
  const chat = useAiChat({ provider, system: PERSONAS[persona].system });

  return (
    <div className="mx-auto flex h-[calc(100svh-7.5rem)] w-full max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={persona} onValueChange={(v) => setPersona(v as PersonaKey)}>
          <SelectTrigger size="sm" className="w-[190px]" aria-label="Persona">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PERSONAS).map(([k, p]) => (
              <SelectItem key={k} value={k}>{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ProviderSelect value={provider} onChange={setProvider} />
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="sm" onClick={chat.regenerate} disabled={chat.busy || chat.messages.length === 0}>
            <RotateCcw /> Retry
          </Button>
          <Button variant="ghost" size="sm" onClick={() => chat.setMessages([])} disabled={chat.busy || chat.messages.length === 0}>
            <Trash2 /> Clear
          </Button>
        </div>
      </div>

      <Card className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
        <ChatMessages
          messages={chat.messages}
          status={chat.status}
          className="min-h-full"
          empty={
            <div className="max-w-xl space-y-4 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#338ced] to-[#00a888] text-white">
                <Sparkles className="size-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">What are we building?</h2>
                <p className="text-sm text-muted-foreground">Streaming via the Vercel AI SDK protocol. Claude, OpenAI or mock behind one endpoint.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => chat.send(s)} className="rounded-xl border bg-muted/30 p-3 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          }
        />
      </Card>

      <ChatComposer onSend={chat.send} onStop={chat.stop} busy={chat.busy} />
    </div>
  );
}
