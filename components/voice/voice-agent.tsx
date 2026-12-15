"use client";

import { Captions, Volume2, VolumeX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChatMessages } from "@/components/chat/chat-messages";
import { useAiChat } from "@/components/chat/use-ai-chat";
import { ProviderSelect, type ProviderChoice } from "@/components/provider-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAudioRecorder } from "@/hooks/use-audio-recorder";
import { useSpeak } from "@/hooks/use-speak";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { AudioBars, MicButton } from "./mic-button";
import { transcribe } from "./voice-recorder";

const LANGS = [
  { value: "en-US", label: "English" },
  { value: "de-DE", label: "Deutsch" },
  { value: "fr-FR", label: "Français" },
  { value: "es-ES", label: "Español" },
];

const RECEPTIONIST =
  "You take damage reports on the claims line of an insurance company. Your replies are spoken aloud: " +
  "max 2 short sentences, no markdown, no lists. Ask one question at a time (what happened, when, customer " +
  "number, how high the damage is). Never promise that a claim is paid. Reply in the caller's language.";

/**
 * The classic voice agent, for comparison: talk -> transcript -> text AI -> spoken reply.
 * Three AIs wait for each other, and tone of voice is lost on the way. Deepslate does it in one step.
 * STT: server (/api/audio-transcribe) or the browser's Web Speech API (free, live captions).
 * TTS: /api/tts (OpenAI) with automatic fallback to browser speechSynthesis.
 */
export function VoiceAgent() {
  const [lang, setLang] = useState("en-US");
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [browserStt, setBrowserStt] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [busy, setBusy] = useState(false);
  const { speak, stop: stopSpeaking, speaking } = useSpeak({ lang });

  const chat = useAiChat({
    provider,
    system: RECEPTIONIST,
    onAssistantText: (text) => {
      if (speakReplies) void speak(text);
    },
  });

  const recorder = useAudioRecorder({
    onStop: async (blob) => {
      setBusy(true);
      try {
        const r = await transcribe(blob, lang.slice(0, 2));
        if (r.text.trim()) chat.send(r.text);
        else toast.info("Didn't catch that. Try again?");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Transcription failed");
      } finally {
        setBusy(false);
      }
    },
  });
  const sr = useSpeechRecognition({ lang });

  const listening = browserStt ? sr.listening : recorder.recording;
  const toggle = () => {
    stopSpeaking(); // barge-in: talking interrupts the agent
    if (browserStt) {
      if (sr.listening) {
        sr.stop();
        const text = `${sr.transcript} ${sr.interim}`.trim();
        sr.reset();
        if (text) chat.send(text);
      } else {
        sr.reset();
        sr.start();
      }
    } else {
      if (recorder.recording) recorder.stop();
      else void recorder.start();
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Talk to the agent</CardTitle>
          <CardDescription>
            Tap to talk, tap again to send. Notice the wait, and that you cannot interrupt.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-5">
          <MicButton
            recording={listening}
            busy={busy || chat.status === "submitted"}
            level={recorder.level}
            onClick={toggle}
          />
          <AudioBars levels={recorder.levels} active={recorder.recording} className="w-full" />
          <p className="text-muted-foreground min-h-10 text-center text-sm">
            {sr.listening
              ? `${sr.transcript} ${sr.interim}`.trim() || "Listening…"
              : busy
                ? "Transcribing…"
                : speaking
                  ? "Speaking…"
                  : chat.busy
                    ? "Thinking…"
                    : "Ready"}
          </p>
          {(recorder.error || sr.error) && (
            <p className="text-destructive text-center text-sm">{recorder.error || sr.error}</p>
          )}

          <div className="grid w-full gap-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <Label>Language</Label>
              <Select value={lang} onValueChange={setLang}>
                <SelectTrigger size="sm" className="w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGS.map((l) => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label>LLM</Label>
              <ProviderSelect value={provider} onChange={setProvider} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="stt" className="flex items-center gap-1.5">
                <Captions className="size-4" /> Browser speech-to-text
              </Label>
              <Switch
                id="stt"
                checked={browserStt}
                onCheckedChange={setBrowserStt}
                disabled={!sr.supported || listening}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="tts" className="flex items-center gap-1.5">
                {speakReplies ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />} Speak replies
              </Label>
              <Switch
                id="tts"
                checked={speakReplies}
                onCheckedChange={(v) => {
                  setSpeakReplies(v);
                  if (!v) stopSpeaking();
                }}
              />
            </div>
            {!sr.supported && <p className="text-muted-foreground text-xs">Browser STT needs Chrome or Safari.</p>}
          </div>
        </CardContent>
      </Card>

      <Card className="min-h-[480px]">
        <CardHeader>
          <CardTitle className="text-base">Conversation</CardTitle>
          <CardDescription>
            Speech to text, then a text AI, then text to speech. Compare it with the Live call page.
          </CardDescription>
        </CardHeader>
        <CardContent className="max-h-[60svh] overflow-y-auto">
          <ChatMessages
            messages={chat.messages}
            status={chat.status}
            empty={
              <p className="text-muted-foreground py-16 text-center text-sm">
                Say “A pipe burst in my kitchen last night.”
              </p>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
