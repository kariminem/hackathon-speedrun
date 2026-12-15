"use client";

import { Download, FileAudio, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { blobToFile, useAudioRecorder } from "@/hooks/use-audio-recorder";
import { postJson } from "@/hooks/use-json";
import { fmtMs } from "@/lib/format";
import type { CallSummary } from "@/lib/tasks";
import { AudioBars, MicButton } from "./mic-button";

export type TranscribeResult = { text: string; provider: string; model: string; ms: number; bytes: number };

/** Upload an audio blob to /api/audio-transcribe. */
export async function transcribe(blob: Blob, language?: string): Promise<TranscribeResult> {
  const form = new FormData();
  form.append("file", blobToFile(blob));
  if (language) form.append("language", language);
  const res = await fetch("/api/audio-transcribe", { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as TranscribeResult;
}

/**
 * Standalone recorder: record -> auto-transcribe -> optional structured call analysis.
 * Drop it anywhere: <VoiceRecorder language="de" onTranscript={(t) => ...} />
 */
export function VoiceRecorder({
  language = "en",
  onTranscript,
}: {
  language?: string;
  onTranscript?: (text: string) => void;
}) {
  const [result, setResult] = useState<TranscribeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<CallSummary | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const rec = useAudioRecorder({
    onStop: async (blob) => {
      setBusy(true);
      setSummary(null);
      try {
        const r = await transcribe(blob, language);
        setResult(r);
        onTranscript?.(r.text);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Transcription failed");
      } finally {
        setBusy(false);
      }
    },
  });

  const analyze = async () => {
    if (!result?.text) return;
    setAnalyzing(true);
    try {
      const r = await postJson<{ data: CallSummary }>("/api/generate", { task: "call_summary", input: result.text });
      setSummary(r.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recorder</CardTitle>
          <CardDescription>MediaRecorder + Web Audio level meter → /api/audio-transcribe</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-5 py-4">
          <MicButton
            recording={rec.recording}
            busy={busy || rec.state === "requesting"}
            level={rec.level}
            onClick={rec.recording ? rec.stop : rec.start}
          />
          <AudioBars levels={rec.levels} active={rec.recording} className="w-full max-w-sm" />
          <div className="text-muted-foreground font-mono text-sm tabular-nums">
            {(rec.durationMs / 1000).toFixed(1)}s {rec.recording ? "· recording" : busy ? "· transcribing…" : ""}
          </div>
          {rec.error && <p className="text-destructive max-w-sm text-center text-sm">{rec.error}</p>}
          {rec.audioUrl && !rec.recording && (
            <div className="flex w-full max-w-sm flex-col gap-2">
              <audio src={rec.audioUrl} controls className="w-full" />
              <div className="flex justify-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={rec.audioUrl} download={blobToFile(rec.audioBlob!).name}>
                    <Download /> Download
                  </a>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    rec.reset();
                    setResult(null);
                    setSummary(null);
                  }}
                >
                  <RotateCcw /> Reset
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileAudio className="size-4" /> Transcript
          </CardTitle>
          <CardDescription>
            {result ? (
              <span className="flex flex-wrap gap-1.5">
                <Badge variant="outline">{result.provider}</Badge>
                <Badge variant="outline" className="font-mono">
                  {result.model}
                </Badge>
                <Badge variant="outline">{fmtMs(result.ms)}</Badge>
                <Badge variant="outline">{(result.bytes / 1024).toFixed(0)} KB</Badge>
              </span>
            ) : (
              "Press the mic, speak, press again."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {busy ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : result ? (
            <p className="text-sm leading-relaxed">{result.text}</p>
          ) : (
            <p className="text-muted-foreground text-sm">Nothing yet.</p>
          )}
          {result && (
            <Button size="sm" onClick={analyze} disabled={analyzing}>
              <Sparkles /> {analyzing ? "Analyzing…" : "Analyze as call (structured JSON)"}
            </Button>
          )}
          {summary && (
            <div className="bg-muted/30 space-y-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap gap-1.5">
                <Badge>{summary.intent}</Badge>
                <Badge variant="outline">{summary.sentiment}</Badge>
                <Badge variant="outline">lang: {summary.language}</Badge>
                {summary.follow_up_required && <Badge variant="outline">follow-up</Badge>}
              </div>
              <p>{summary.summary}</p>
              <ul className="text-muted-foreground ml-5 list-disc">
                {summary.action_items.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
