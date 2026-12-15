"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Browser mic recording with live level meter. Works in Chrome, Edge, Firefox and
 * Safari (Safari records audio/mp4 instead of webm - handled automatically).
 *
 *   const rec = useAudioRecorder({ onStop: (blob) => upload(blob) });
 *   <button onClick={rec.recording ? rec.stop : rec.start}>...</button>
 *   rec.levels  -> number[] (0..1) for a visualiser, rec.durationMs, rec.audioUrl
 *
 * Mic access needs a secure context: http://localhost or HTTPS (use a tunnel for phones).
 */

export type RecorderState = "idle" | "requesting" | "recording" | "stopped" | "error";

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

export function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported?.(t));
}

/** File extension that speech-to-text APIs recognise for a given MIME type. */
export function extensionFor(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mp4") || mime.includes("aac") || mime.includes("m4a")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

export function blobToFile(blob: Blob, basename = "recording"): File {
  const type = blob.type || "audio/webm";
  return new File([blob], `${basename}.${extensionFor(type)}`, { type });
}

type Options = {
  onStop?: (blob: Blob) => void;
  maxDurationMs?: number;
  bands?: number; // number of bars in `levels`
};

export function useAudioRecorder({ onStop, maxDurationMs = 5 * 60_000, bands = 24 }: Options = {}) {
  const [state, setState] = useState<RecorderState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(bands).fill(0));

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const onStopRef = useRef(onStop);
  useEffect(() => {
    onStopRef.current = onStop;
  });

  const cleanupAudio = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    setLevel(0);
    setLevels(Array(bands).fill(0));
  }, [bands]);

  const stop = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      setError("Microphone needs HTTPS or localhost. Open via http://localhost:3000 or a tunnel URL.");
      setState("error");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser does not support audio recording.");
      setState("error");
      return;
    }
    setState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      // Level meter (AudioContext must be created inside the click handler for Safari).
      const Ctx =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const freq = new Uint8Array(analyser.frequencyBinCount);
      const time = new Uint8Array(analyser.fftSize);
      let lastPaint = 0;
      const tick = (now: number) => {
        rafRef.current = requestAnimationFrame(tick);
        if (now - lastPaint < 33) return; // ~30 fps is plenty
        lastPaint = now;
        analyser.getByteTimeDomainData(time);
        let sum = 0;
        for (let i = 0; i < time.length; i++) {
          const v = (time[i] - 128) / 128;
          sum += v * v;
        }
        setLevel(Math.min(1, Math.sqrt(sum / time.length) * 3));
        analyser.getByteFrequencyData(freq);
        const per = Math.floor(freq.length / bands) || 1;
        setLevels(
          Array.from({ length: bands }, (_, b) => {
            let s = 0;
            for (let i = 0; i < per; i++) s += freq[b * per + i] ?? 0;
            return s / per / 255;
          }),
        );
        const elapsed = Date.now() - startedAtRef.current;
        setDurationMs(elapsed);
        if (elapsed >= maxDurationMs) stop();
      };
      rafRef.current = requestAnimationFrame(tick);

      const mimeType = pickMimeType();
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || "audio/webm" });
        setAudioBlob(blob);
        setAudioUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
        setDurationMs(Date.now() - startedAtRef.current);
        setState("stopped");
        cleanupAudio();
        onStopRef.current?.(blob);
      };
      startedAtRef.current = Date.now();
      setDurationMs(0);
      rec.start(250); // gather data every 250ms so nothing is lost on stop
      setState("recording");
    } catch (err) {
      cleanupAudio();
      const name = err instanceof DOMException ? err.name : "";
      setError(
        name === "NotAllowedError"
          ? "Microphone permission denied. Allow it in the browser's address bar (and macOS System Settings → Privacy → Microphone)."
          : name === "NotFoundError"
            ? "No microphone found."
            : `Could not start recording: ${err instanceof Error ? err.message : String(err)}`,
      );
      setState("error");
    }
  }, [bands, cleanupAudio, maxDurationMs, stop]);

  const reset = useCallback(() => {
    stop();
    setAudioBlob(null);
    setAudioUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setDurationMs(0);
    setError(null);
    setState("idle");
  }, [stop]);

  useEffect(() => () => cleanupAudio(), [cleanupAudio]);

  return {
    state,
    recording: state === "recording",
    error,
    audioBlob,
    audioUrl,
    durationMs,
    level,
    levels,
    start,
    stop,
    reset,
  };
}
