"use client";

import { Headphones, Plug, PlugZap, Radio } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSpeak } from "@/hooks/use-speak";
import { base64ToInt16, int16ToBase64, PcmPlayer, startMicPcm, type MicPcmHandle } from "@/lib/realtime-audio";

/**
 * ----- ADAPT THESE TWO FUNCTIONS TO THE PROVIDER'S PROTOCOL -----------------
 * "deepslate": binary PCM16 up, PCM16 + JSON events down, via scripts/deepslate-bridge.mjs.
 * "binary": raw PCM16 frames both ways (works with scripts/ws-echo.mjs).
 * "json-base64": { type: "audio", audio: "<base64 pcm16>" } both ways, the most common
 * shape for realtime speech-to-speech APIs. Check their docs for the exact field names,
 * sample rate (16k vs 24k) and any session/auth message to send on open.
 */
type Protocol = "deepslate" | "binary" | "json-base64";

const DEFAULT_URL: Record<Protocol, string> = {
  deepslate: "ws://localhost:8788",
  binary: "ws://localhost:8787",
  "json-base64": "wss://",
};

function encodeFrame(pcm: Int16Array, protocol: Protocol): string | ArrayBuffer {
  if (protocol !== "json-base64")
    return pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer;
  return JSON.stringify({ type: "audio", audio: int16ToBase64(pcm) });
}

function decodeMessage(data: unknown): { audio?: Int16Array; text?: string; event?: string } {
  if (data instanceof ArrayBuffer) return { audio: new Int16Array(data, 0, Math.floor(data.byteLength / 2)) };
  if (typeof data === "string") {
    try {
      const msg = JSON.parse(data);
      if (typeof msg.audio === "string") return { audio: base64ToInt16(msg.audio) };
      if (typeof msg.delta === "string" && msg.type?.includes("audio")) return { audio: base64ToInt16(msg.delta) };
      return { text: msg.text ?? msg.transcript ?? msg.message, event: msg.type ?? "message" };
    } catch {
      return { text: data };
    }
  }
  return {};
}
// ---------------------------------------------------------------------------

type LogLine = { at: number; dir: "in" | "out" | "sys" | "you" | "ai" | "tool"; text: string };

const LOG_COLOR: Record<LogLine["dir"], string> = {
  in: "text-[#00a888]",
  out: "text-[#338ced]",
  sys: "text-[#d28e05]",
  you: "text-[#338ced]",
  ai: "text-[#00a888]",
  tool: "text-[#e76624]",
};

/** JSON events from scripts/deepslate-bridge.mjs. */
type BridgeEvent = {
  type: string;
  text?: string;
  message?: string;
  language?: string | null;
  name?: string;
  input?: unknown;
  result?: unknown;
  ms?: number;
  mode?: string;
  tools?: number;
};

export function RealtimePanel() {
  const [protocol, setProtocol] = useState<Protocol>("deepslate");
  const [url, setUrl] = useState(DEFAULT_URL.deepslate);
  const [lang, setLang] = useState("en-US");
  const { speak, stop: stopSpeaking } = useSpeak({ engine: "browser", lang });
  const [rate, setRate] = useState("16000");
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const [stats, setStats] = useState({ sent: 0, received: 0, bufferedMs: 0, level: 0 });
  const [log, setLog] = useState<LogLine[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicPcmHandle | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const counters = useRef({ sent: 0, received: 0 });
  const reply = useRef({ text: "", hadAudio: false });

  const addLog = (dir: LogLine["dir"], text: string) =>
    setLog((l) => [{ at: Date.now(), dir, text }, ...l].slice(0, 40));

  // The socket handlers outlive the render that created them, so reach speech through a ref.
  const speechRef = useRef({ speak, stopSpeaking });
  useEffect(() => {
    speechRef.current = { speak, stopSpeaking };
  }, [speak, stopSpeaking]);

  const onBridgeEvent = (e: BridgeEvent, player: PcmPlayer) => {
    switch (e.type) {
      case "ready":
        return addLog(
          "sys",
          `session ready · ${e.mode === "live" ? "LIVE Deepslate" : "MOCK conversation"} · ${e.tools} tools`,
        );
      case "user_transcript":
        if (e.language) setLang(e.language);
        return addLog("you", e.text ?? "");
      case "response_begin":
        reply.current = { text: "", hadAudio: false };
        return;
      case "assistant_text":
        reply.current.text += e.text ?? "";
        return;
      case "response_end":
        if (!reply.current.text) return;
        addLog("ai", reply.current.text);
        // No voice configured upstream: read the reply with the browser voice instead.
        if (!reply.current.hadAudio) void speechRef.current.speak(reply.current.text);
        return;
      case "interrupt": // barge-in: the caller started talking
        player.interrupt();
        return speechRef.current.stopSpeaking();
      case "tool_call":
        return addLog("tool", `→ ${e.name} ${JSON.stringify(e.input)}`);
      case "tool_result":
        return addLog("tool", `← ${e.name} (${e.ms} ms) ${JSON.stringify(e.result)}`.slice(0, 260));
      case "error":
        return addLog("sys", `error: ${e.message}`);
    }
  };

  const disconnect = () => {
    speechRef.current.stopSpeaking();
    micRef.current?.stop();
    micRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
    setStatus("idle");
  };

  const connect = async () => {
    disconnect();
    setStatus("connecting");
    counters.current = { sent: 0, received: 0 };
    const sampleRate = Number(rate);
    const player = new PcmPlayer(sampleRate);
    await player.resume(); // inside the click handler -> allowed to play audio
    playerRef.current = player;

    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;
    ws.onopen = async () => {
      addLog("sys", `connected to ${url}`);
      // Many APIs expect a session/config message first. The bridge does:
      if (protocol === "deepslate") ws.send(JSON.stringify({ type: "session.start", sampleRate, greet: true }));
      try {
        micRef.current = await startMicPcm({
          sampleRate,
          frameMs: 20,
          onFrame: (pcm) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            ws.send(encodeFrame(pcm, protocol));
            counters.current.sent++;
          },
        });
        setStatus("live");
      } catch (err) {
        addLog("sys", `mic error: ${err instanceof Error ? err.message : String(err)}`);
        setStatus("error");
        ws.close();
      }
    };
    ws.onmessage = (e) => {
      if (protocol === "deepslate" && typeof e.data === "string")
        return onBridgeEvent(JSON.parse(e.data) as BridgeEvent, player);
      const msg = decodeMessage(e.data);
      if (msg.audio) {
        reply.current.hadAudio = true;
        player.enqueue(msg.audio);
        counters.current.received++;
      } else if (msg.text || msg.event) {
        addLog("in", `${msg.event ?? "text"}: ${msg.text ?? ""}`.slice(0, 200));
        // Barge-in hook: when the API says the user started speaking, stop playback.
        if (msg.event?.includes("speech_started") || msg.event?.includes("interrupt")) player.interrupt();
      }
    };
    ws.onerror = () => {
      addLog(
        "sys",
        `websocket error. Is the server running? ./run.sh ${protocol === "deepslate" ? "deepslate" : "ws:echo"}`,
      );
      setStatus("error");
    };
    ws.onclose = (e) => {
      addLog("sys", `closed (${e.code}${e.reason ? `: ${e.reason}` : ""})`);
      micRef.current?.stop();
      micRef.current = null;
      setStatus((s) => (s === "error" ? s : "idle"));
    };
  };

  useEffect(() => {
    const t = setInterval(() => {
      setStats({
        sent: counters.current.sent,
        received: counters.current.received,
        bufferedMs: playerRef.current?.bufferedMs ?? 0,
        level: micRef.current?.level() ?? 0,
      });
    }, 200);
    return () => {
      clearInterval(t);
      disconnect();
    };
  }, []);

  const live = status === "live";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Radio className="size-4" /> Realtime audio over WebSocket
          </CardTitle>
          <CardDescription>
            Mic → PCM16 frames (20 ms) → WebSocket → PCM playback. The plumbing for low-latency speech-to-speech APIs.
            Start <code className="font-mono">./run.sh deepslate</code> for the voice agent (mock until you add keys) or{" "}
            <code className="font-mono">./run.sh ws:echo</code> for an echo test.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ws-url">WebSocket URL</Label>
            <Input
              id="ws-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={live}
              className="font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Protocol</Label>
              <Select
                value={protocol}
                onValueChange={(v) => {
                  setProtocol(v as Protocol);
                  setUrl(DEFAULT_URL[v as Protocol]);
                }}
                disabled={live}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deepslate">Deepslate bridge</SelectItem>
                  <SelectItem value="binary">Binary PCM16 (echo)</SelectItem>
                  <SelectItem value="json-base64">JSON + base64</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Sample rate</Label>
              <Select value={rate} onValueChange={setRate} disabled={live}>
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="16000">16 kHz</SelectItem>
                  <SelectItem value="24000">24 kHz</SelectItem>
                  <SelectItem value="48000">48 kHz</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {live || status === "connecting" ? (
              <Button variant="secondary" onClick={disconnect}>
                <Plug /> Disconnect
              </Button>
            ) : (
              <Button onClick={connect}>
                <PlugZap /> Connect & stream mic
              </Button>
            )}
            <Badge variant="outline" className="gap-1.5">
              <span
                className={
                  live
                    ? "size-1.5 rounded-full bg-[#53c556]"
                    : status === "error"
                      ? "size-1.5 rounded-full bg-[#eb6263]"
                      : "bg-muted-foreground size-1.5 rounded-full"
                }
              />
              {status}
            </Badge>
          </div>
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Headphones className="size-3.5" /> Use headphones, or the speaker output feeds back into the mic and
            interrupts the agent.
          </p>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Frames sent", stats.sent],
              ["Frames recv", stats.received],
              ["Buffered", `${Math.round(stats.bufferedMs)} ms`],
            ].map(([k, v]) => (
              <div key={k} className="bg-muted/30 rounded-lg border p-2">
                <div className="font-mono text-sm tabular-nums">{v}</div>
                <div className="text-muted-foreground text-[10px]">{k}</div>
              </div>
            ))}
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div
              className="h-full bg-[#338ced] transition-[width] duration-150"
              style={{ width: `${Math.round(stats.level * 100)}%` }}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Event log</CardTitle>
          <CardDescription>
            Transcripts, replies and tool calls, newest first. Audio frames are counted, not logged.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="bg-muted/20 h-[340px] space-y-1 overflow-y-auto rounded-lg border p-3 font-mono text-xs">
            {log.length === 0 && <p className="text-muted-foreground">No events yet.</p>}
            {log.map((l, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-muted-foreground shrink-0 whitespace-nowrap">
                  {new Date(l.at).toLocaleTimeString()}
                </span>
                <span className={`w-7 shrink-0 ${LOG_COLOR[l.dir]}`}>{l.dir}</span>
                <span className="min-w-0 wrap-anywhere">{l.text}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
