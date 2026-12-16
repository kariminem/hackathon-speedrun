"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useSpeak } from "@/hooks/use-speak";
import type { CallRecord } from "@/lib/calls";
import { PcmPlayer, startMicPcm, type MicPcmHandle } from "@/lib/realtime-audio";
import type { Trip } from "@/lib/trip";
import { parseSummary, SUMMARY_INSTRUCTIONS, SUMMARY_PROMPT, type CallSummary, type Scenario } from "@/lib/scenarios";

/**
 * One phone call, from "Start" to the saved record. Talks to scripts/deepslate-bridge.mjs.
 *   const call = useCall(scenario);
 *   call.start(); call.hangUp(); call.say("typed text"); call.whisper("offer Thursday instead");
 */

const BRIDGE_URL = process.env.NEXT_PUBLIC_BRIDGE_URL ?? "ws://localhost:8788";
const SAMPLE_RATE = 24_000; // must match SAMPLE_RATE in scripts/deepslate-bridge.mjs
const SPEECH_LEVEL = 0.015; // louder than this counts as the caller speaking
const SUMMARY_TIMEOUT_MS = 10_000;

export type TranscriptItem = {
  key: string;
  who: "caller" | "agent" | "note";
  text: string;
  turn: number | null;
  interrupted?: boolean;
};
export type ToolItem = {
  id: string;
  name: string;
  title: string;
  input: Record<string, unknown>;
  result?: unknown;
  ms?: number;
};
export type CallStatus = "idle" | "connecting" | "live" | "ending" | "ended";

export type CallState = {
  status: CallStatus;
  mode: "live" | "practice" | null;
  voice: string | null;
  greeting: string;
  startedAt: number | null;
  endedAt: number | null;
  transcript: TranscriptItem[];
  tools: ToolItem[];
  details: Record<string, string>; // field key -> value
  trip: Trip | null; // the passenger card, only for SpreeAir
  responseMs: number[];
  summary: CallSummary | null;
  error: string | null;
  micError: string | null;
};

const EMPTY: CallState = {
  status: "idle",
  mode: null,
  voice: null,
  greeting: "",
  startedAt: null,
  endedAt: null,
  transcript: [],
  tools: [],
  details: {},
  trip: null,
  responseMs: [],
  summary: null,
  error: null,
  micError: null,
};

type Action =
  | { type: "connecting" }
  | { type: "ready"; mode: "live" | "practice"; voice: string | null; greeting: string }
  | { type: "line"; who: TranscriptItem["who"]; text: string; turn?: number | null }
  | { type: "agent_text"; text: string; turn: number | null }
  | { type: "interrupted" }
  | { type: "tool_call"; tool: ToolItem }
  | { type: "details"; values: Record<string, string> }
  | { type: "tool_result"; id: string; result: unknown; ms: number; trip?: Trip }
  | { type: "response_ms"; ms: number }
  | { type: "mic_error"; message: string }
  | { type: "ending" }
  | { type: "ended"; summary: CallSummary | null; error?: string }
  | { type: "reset" };

const newKey = () => Math.random().toString(36).slice(2);

function reducer(s: CallState, a: Action): CallState {
  switch (a.type) {
    case "connecting":
      return { ...EMPTY, status: "connecting" };
    case "ready":
      return {
        ...s,
        status: "live",
        mode: a.mode,
        voice: a.voice,
        greeting: a.greeting,
        startedAt: Date.now(),
        transcript: [{ key: "greeting", who: "agent", text: a.greeting, turn: null }],
      };
    case "line": {
      const item: TranscriptItem = { key: newKey(), who: a.who, text: a.text, turn: a.turn ?? null };
      // What the caller said is written down a moment later than it is answered. Put it in order.
      const at = s.transcript.findIndex((t) => t.turn !== null && item.turn !== null && t.turn > item.turn);
      const transcript =
        at < 0 ? [...s.transcript, item] : [...s.transcript.slice(0, at), item, ...s.transcript.slice(at)];
      return { ...s, transcript };
    }
    case "agent_text": {
      const i = s.transcript.findLastIndex((t) => t.who === "agent" && t.key !== "greeting" && t.turn === a.turn);
      if (i < 0)
        return { ...s, transcript: [...s.transcript, { key: newKey(), who: "agent", text: a.text, turn: a.turn }] };
      return { ...s, transcript: s.transcript.map((t, n) => (n === i ? { ...t, text: t.text + a.text } : t)) };
    }
    case "interrupted": {
      const i = s.transcript.findLastIndex((t) => t.who === "agent");
      return { ...s, transcript: s.transcript.map((t, n) => (n === i ? { ...t, interrupted: true } : t)) };
    }
    case "tool_call": {
      const { name, input } = a.tool;
      const details =
        name === "save_detail" && input.field
          ? { ...s.details, [String(input.field).trim()]: String(input.value ?? "") }
          : s.details;
      return { ...s, details, tools: [...s.tools, a.tool] };
    }
    case "details":
      return { ...s, details: { ...s.details, ...a.values } };
    case "tool_result":
      return {
        ...s,
        trip: a.trip ?? s.trip,
        tools: s.tools.map((t) => (t.id === a.id ? { ...t, result: a.result, ms: a.ms } : t)),
      };
    case "response_ms":
      return { ...s, responseMs: [...s.responseMs, a.ms] };
    case "mic_error":
      return { ...s, micError: a.message };
    case "ending":
      return { ...s, status: "ending", endedAt: Date.now() };
    case "ended":
      return { ...s, status: "ended", endedAt: s.endedAt ?? Date.now(), summary: a.summary, error: a.error ?? null };
    case "reset":
      return EMPTY;
  }
}

/** Deepslate may also send the greeting back as text. Show it once. */
export function visibleTranscript(s: CallState): TranscriptItem[] {
  const firstCaller = s.transcript.findIndex((t) => t.who === "caller");
  return s.transcript.filter((t, i) => {
    if (!t.text.trim()) return false;
    const beforeCaller = firstCaller < 0 || i < firstCaller;
    return !(t.key !== "greeting" && t.who === "agent" && beforeCaller && s.greeting.startsWith(t.text.trim()));
  });
}

function loudness(pcm: Int16Array) {
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += (pcm[i] / 0x8000) ** 2;
  return Math.sqrt(sum / (pcm.length || 1));
}

export function useCall(scenario: Scenario) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const {
    speak,
    stop: stopSpeaking,
    speaking,
  } = useSpeak({
    engine: "browser",
    lang: scenario.language === "de" ? "de-DE" : "en-US",
  });

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicPcmHandle | null>(null);
  const player = useRef<PcmPlayer | null>(null);
  const muted = useRef(false);
  const queryAnswer = useRef<((text: string) => void) | null>(null);
  const reply = useRef({ text: "", hadAudio: false });
  const timing = useRef({ lastLoud: 0, waiting: false });

  // Socket handlers outlive the render that created them, so they read the latest values from here.
  const latest = useRef({ state, scenario, speak, stopSpeaking, speaking });
  useEffect(() => {
    latest.current = { state, scenario, speak, stopSpeaking, speaking };
  });

  const answerStarted = () => {
    if (!timing.current.waiting) return;
    timing.current.waiting = false;
    const ms = Date.now() - timing.current.lastLoud;
    if (ms > 50 && ms < 10_000) dispatch({ type: "response_ms", ms });
  };

  const release = useCallback(() => {
    mic.current?.stop();
    mic.current = null;
    player.current?.close();
    player.current = null;
    latest.current.stopSpeaking();
    const socket = ws.current;
    ws.current = null;
    socket?.close();
  }, []);

  const save = useCallback(async (summary: CallSummary | null) => {
    const { state: s, scenario: sc } = latest.current;
    const lines = visibleTranscript(s);
    if (!s.startedAt || !lines.some((t) => t.who === "caller")) return; // nothing was said
    const label = new Map(sc.fields.map((f) => [f.key, f.label]));
    const record: CallRecord = {
      id: `call-${s.startedAt}`,
      source: s.mode === "live" ? "live" : "practice",
      scenario: sc.title,
      startedAt: new Date(s.startedAt).toISOString(),
      durationSec: Math.round(((s.endedAt ?? Date.now()) - s.startedAt) / 1000),
      transcript: lines.map(({ who, text }) => ({ who, text: text.trim() })),
      details: Object.fromEntries(Object.entries(s.details).map(([k, v]) => [label.get(k) ?? k, v])),
      actions: s.tools
        .filter((t) => t.name !== "save_detail")
        .map(({ title, name, input, result }) => ({ title, name, input, result: result ?? null })),
      responseMs: s.responseMs,
      summary,
    };
    const res = await fetch("/api/calls", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(record),
    });
    if (!res.ok) throw new Error(`The call could not be saved (HTTP ${res.status})`);
  }, []);

  const onEvent = useCallback((e: Record<string, unknown>) => {
    const text = typeof e.text === "string" ? e.text : "";
    const turn = typeof e.turn === "number" ? e.turn : null;
    switch (e.type) {
      case "ready": {
        const greeting = String(e.greeting ?? "");
        const voice = typeof e.voice === "string" ? e.voice : null;
        dispatch({ type: "ready", mode: e.mode === "live" ? "live" : "practice", voice, greeting });
        if (!voice) void latest.current.speak(greeting);
        return;
      }
      case "user_transcript":
        return dispatch({ type: "line", who: "caller", text, turn });
      case "response_begin":
        reply.current = { text: "", hadAudio: false };
        return;
      case "assistant_text":
        // With a Deepslate voice, sound is what counts. Without one, text is the first sign of life.
        if (!latest.current.state.voice) answerStarted();
        reply.current.text += text;
        return dispatch({ type: "agent_text", text, turn });
      case "response_end":
        if (!latest.current.state.voice && !reply.current.hadAudio && reply.current.text)
          void latest.current.speak(reply.current.text);
        return;
      case "interrupt":
        if ((player.current?.bufferedMs ?? 0) > 200) dispatch({ type: "interrupted" });
        player.current?.interrupt();
        return;
      case "tool_call":
        return dispatch({
          type: "tool_call",
          tool: {
            id: String(e.id),
            name: String(e.name),
            title: String(e.title),
            input: (e.input ?? {}) as Record<string, unknown>,
          },
        });
      case "details":
        return dispatch({ type: "details", values: e.values as Record<string, string> });
      case "tool_result":
        return dispatch({
          type: "tool_result",
          id: String(e.id),
          result: e.result,
          ms: Number(e.ms),
          trip: e.trip as Trip | undefined,
        });
      case "query_result":
        queryAnswer.current?.(text);
        queryAnswer.current = null;
        return;
      case "error":
        return dispatch({ type: "line", who: "note", text: `Error: ${String(e.message)}` });
    }
  }, []);

  const start = useCallback(async () => {
    release();
    dispatch({ type: "connecting" });
    timing.current = { lastLoud: 0, waiting: false };
    muted.current = false;

    const out = new PcmPlayer(SAMPLE_RATE);
    player.current = out;
    await out.resume(); // we are inside a click, so the browser allows sound

    const socket = new WebSocket(BRIDGE_URL);
    socket.binaryType = "arraybuffer";
    ws.current = socket;
    let opened = false;

    socket.onopen = async () => {
      opened = true;
      socket.send(JSON.stringify({ type: "session.start", scenario: latest.current.scenario.id }));
      try {
        const handle = await startMicPcm({
          sampleRate: SAMPLE_RATE,
          frameMs: 20,
          onFrame: (pcm) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            // While the browser reads an answer aloud, the mic would hear it and reply to itself.
            if (muted.current || latest.current.speaking) pcm = new Int16Array(pcm.length);
            else if (loudness(pcm) > SPEECH_LEVEL) timing.current = { lastLoud: Date.now(), waiting: true };
            socket.send(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer);
          },
        });
        if (ws.current !== socket) return handle.stop(); // hung up while the browser asked for the mic
        mic.current = handle;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        dispatch({ type: "mic_error", message: `No microphone (${reason}). You can still type as the caller.` });
      }
    };
    socket.onmessage = (e) => {
      if (typeof e.data === "string") return onEvent(JSON.parse(e.data));
      answerStarted();
      reply.current.hadAudio = true;
      out.enqueue(new Int16Array(e.data, 0, Math.floor(e.data.byteLength / 2)));
    };
    socket.onclose = (e) => {
      if (ws.current !== socket) return; // we closed it ourselves
      const notes = latest.current.state.transcript.filter((t) => t.who === "note");
      const reason = opened
        ? (notes.at(-1)?.text ?? `The call was cut off (${e.reason || e.code}).`)
        : "The voice bridge is not running. Start the app with ./run.sh dev";
      release();
      save(null).catch(() => {});
      dispatch({ type: "ended", summary: null, error: reason });
    };
  }, [onEvent, release, save]);

  const hangUp = useCallback(async () => {
    const socket = ws.current;
    if (!socket) return;
    if (latest.current.state.status !== "live") {
      release();
      return dispatch({ type: "reset" });
    }
    mic.current?.stop();
    mic.current = null;
    player.current?.interrupt();
    latest.current.stopSpeaking();
    dispatch({ type: "ending" });

    const answer = new Promise<string>((resolve) => {
      queryAnswer.current = resolve;
      setTimeout(() => resolve(""), SUMMARY_TIMEOUT_MS);
    });
    socket.send(
      JSON.stringify({ type: "query", id: "summary", prompt: SUMMARY_PROMPT, instructions: SUMMARY_INSTRUCTIONS }),
    );
    const summary = parseSummary(await answer);
    if (ws.current !== socket) return; // the connection dropped meanwhile and was handled there
    let error: string | undefined;
    try {
      await save(summary);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    release();
    dispatch({ type: "ended", summary, error });
  }, [release, save]);

  const say = useCallback((text: string) => {
    if (!ws.current || !text.trim()) return;
    player.current?.interrupt();
    latest.current.stopSpeaking();
    timing.current = { lastLoud: Date.now(), waiting: true };
    ws.current.send(JSON.stringify({ type: "text", text: text.trim() }));
    dispatch({ type: "line", who: "caller", text: text.trim() });
  }, []);

  const whisper = useCallback((text: string) => {
    if (!ws.current || !text.trim()) return;
    ws.current.send(JSON.stringify({ type: "whisper", text: text.trim() }));
    dispatch({ type: "line", who: "note", text: `You whispered to the agent: ${text.trim()}` });
  }, []);

  const reset = useCallback(() => {
    release();
    dispatch({ type: "reset" });
  }, [release]);

  useEffect(() => release, [release]);

  return {
    state,
    start,
    hangUp,
    say,
    whisper,
    reset,
    setMuted: (m: boolean) => void (muted.current = m),
    micLevel: () => (muted.current ? 0 : (mic.current?.level() ?? 0)),
    agentSpeaking: () => latest.current.speaking || (player.current?.bufferedMs ?? 0) > 0,
  };
}
