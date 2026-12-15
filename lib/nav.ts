import { Bot, LayoutDashboard, MessageSquare, Mic, type LucideIcon } from "lucide-react";

/** Single source of truth for navigation. Add a page = add a line here. */
export const NAV: { title: string; href: string; icon: LucideIcon; description: string }[] = [
  { title: "Dashboard", href: "/", icon: LayoutDashboard, description: "Energy, pipeline & voice-agent KPIs" },
  { title: "Chat", href: "/chat", icon: MessageSquare, description: "Streaming LLM chat (Claude / OpenAI / mock)" },
  { title: "Voice", href: "/voice", icon: Mic, description: "Record, transcribe, talk to the agent, realtime audio" },
  { title: "Agent", href: "/agent", icon: Bot, description: "Tool-calling agent + step-by-step workflow timeline" },
];
