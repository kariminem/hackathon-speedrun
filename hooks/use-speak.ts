"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchHealth } from "@/components/provider-badge";

/**
 * Text-to-speech with automatic fallback:
 *   engine "auto"   -> try /api/tts (OpenAI voice), fall back to the browser voice
 *   engine "server" -> /api/tts only
 *   engine "browser"-> window.speechSynthesis only (free, offline, instant)
 *
 *   const { speak, stop, speaking } = useSpeak({ lang: "de-DE" });
 *   await speak("Hallo!");
 */

type Engine = "auto" | "server" | "browser";

export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_~#>|]+/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function useSpeak({
  engine = "auto",
  lang = "en-US",
  voice,
}: { engine?: Engine; lang?: string; voice?: string } = {}) {
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const serverOkRef = useRef(true);

  const stop = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  const speakBrowser = useCallback(
    (text: string) =>
      new Promise<void>((resolve) => {
        const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
        if (!synth) return resolve();
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        const match =
          synth.getVoices().find((v) => v.lang === lang) ??
          synth.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
        if (match) u.voice = match;
        // Chrome sometimes never reports the end. Do not wait for it longer than the text can take.
        const limit = setTimeout(resolve, 3000 + text.length * 110);
        u.onend = u.onerror = () => {
          clearTimeout(limit);
          resolve();
        };
        synth.speak(u);
      }),
    [lang],
  );

  const speakServer = useCallback(
    async (text: string) => {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, voice }),
      });
      if (!res.ok) throw new Error(`TTS ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audioRef.current = audio;
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error("audio playback failed"));
        audio.play().catch(reject);
      });
      URL.revokeObjectURL(url);
    },
    [voice],
  );

  const speak = useCallback(
    async (raw: string) => {
      const text = stripMarkdown(raw).slice(0, 4000);
      if (!text) return;
      stop();
      setSpeaking(true);
      try {
        // auto: skip the server round-trip entirely when server TTS is off (no key, or OPENAI_TTS_MODEL=off)
        if (engine === "auto" && serverOkRef.current) {
          const health = await fetchHealth();
          if (health && health.features.tts !== "openai") serverOkRef.current = false;
        }
        if (engine === "browser" || (engine === "auto" && !serverOkRef.current)) {
          await speakBrowser(text);
        } else {
          try {
            await speakServer(text);
          } catch (err) {
            if (engine === "server") throw err;
            serverOkRef.current = false; // remember: no server TTS, go straight to browser next time
            await speakBrowser(text);
          }
        }
      } finally {
        setSpeaking(false);
      }
    },
    [engine, speakBrowser, speakServer, stop],
  );

  useEffect(() => () => stop(), [stop]);

  return { speak, stop, speaking };
}
