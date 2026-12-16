"use client";

import {
  CalendarCheck,
  Headphones,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Plane,
  RotateCcw,
  Send,
  ShieldCheck,
  TriangleAlert,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { median } from "@/lib/calls";
import { fmtDuration, fmtMs } from "@/lib/format";
import { SCENARIOS, type Scenario } from "@/lib/scenarios";
import { cn } from "@/lib/utils";
import { Actions, Details, Summary, Transcript } from "./call-parts";
import { TripCard } from "./trip-card";
import { useCall, visibleTranscript } from "./use-call";

const ICONS: Record<string, typeof Phone> = {
  spreeair: Plane,
  "spreeair-de": Plane,
  insurance: ShieldCheck,
  energy: Zap,
  booking: CalendarCheck,
};

export function CallConsole() {
  const [id, setId] = useState(SCENARIOS[0].id);
  const [inCall, setInCall] = useState(false);
  const scenario = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" role="radiogroup" aria-label="Scenario">
        {SCENARIOS.map((s) => {
          const Icon = ICONS[s.id] ?? Phone;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === id}
              disabled={inCall && s.id !== id}
              onClick={() => setId(s.id)}
              className={cn(
                "focus-visible:ring-ring/50 flex items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:ring-4 focus-visible:outline-none disabled:opacity-40",
                s.id === id ? "border-[#338ced] bg-[#338ced]/10" : "hover:bg-muted/40",
              )}
            >
              <Icon
                className={cn("mt-0.5 size-5 shrink-0", s.id === id ? "text-[#338ced]" : "text-muted-foreground")}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{s.title}</span>
                <span className="text-muted-foreground block text-xs">{s.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      {/* A new key gives every scenario a fresh call. */}
      <Call key={id} scenario={scenario} onBusy={setInCall} />
    </>
  );
}

function Call({ scenario, onBusy }: { scenario: Scenario; onBusy: (busy: boolean) => void }) {
  const call = useCall(scenario);
  const { state } = call;
  const busy = state.status === "connecting" || state.status === "live" || state.status === "ending";
  useEffect(() => onBusy(busy), [busy, onBusy]);

  const lines = visibleTranscript(state);
  const actions = state.tools.filter((t) => t.name !== "save_detail").map((t) => ({ key: t.id, ...t }));
  const typical = median(state.responseMs);
  const hasTrip = scenario.tools.includes("lookup_booking");
  const missing = scenario.fields.filter((f) => !state.details[f.key]).length;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_320px]">
      <div className="space-y-4">
        <PhoneCard call={call} scenario={scenario} />
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base">Try saying</CardTitle>
            {state.mode === "practice" && (
              <CardDescription>Practice mode plays a script, whatever you say.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {scenario.tryThis.map((t) => (
                <li key={t} className="text-muted-foreground border-l-2 pl-3">
                  {t}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 space-y-4">
        {state.error && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>The call stopped</AlertTitle>
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
        {state.micError && (
          <Alert>
            <MicOff />
            <AlertTitle>Microphone</AlertTitle>
            <AlertDescription>{state.micError}</AlertDescription>
          </Alert>
        )}
        {hasTrip && <TripCard trip={state.trip} />}
        {(state.status === "ending" || state.status === "ended") && (state.status === "ending" || state.summary) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Call summary</CardTitle>
              <CardDescription>
                {state.mode === "practice"
                  ? "Scripted example, because this was a practice call"
                  : "Written by Deepslate from the conversation"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {state.summary ? (
                <Summary summary={state.summary} />
              ) : (
                <div className="space-y-2" aria-label="Writing the summary">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              )}
              {state.status === "ended" && state.summary && (
                <Button asChild variant="link" className="mt-2 h-auto p-0">
                  <Link href="/calls">See all calls</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        )}
        <Card className={cn(hasTrip ? "h-[min(520px,56svh)] min-h-[360px]" : "h-[min(620px,70svh)] min-h-[420px]")}>
          <CardHeader>
            <CardTitle className="text-base">Conversation</CardTitle>
            <CardDescription>{scenario.company} (invented company)</CardDescription>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
            {lines.length ? (
              <Transcript lines={lines} agentName={scenario.agentName} follow />
            ) : (
              <p className="text-muted-foreground m-auto max-w-xs text-center text-sm">
                Press Start call, then speak as if you were the customer.
              </p>
            )}
            {state.status === "live" && <Composer onSay={call.say} onWhisper={call.whisper} />}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4 lg:col-span-2 xl:col-span-1">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
            <CardDescription>
              {missing ? `Fills itself in while you talk. ${missing} missing.` : "Everything collected."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Details fields={scenario.fields} values={state.details} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What the agent did</CardTitle>
            {typical !== null && state.mode === "live" && (
              <CardDescription>Usually starts answering after {fmtMs(typical)}</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <Actions items={actions} empty="Look-ups and bookings appear here during the call." />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function PhoneCard({ call, scenario }: { call: ReturnType<typeof useCall>; scenario: Scenario }) {
  const { state, micLevel, agentSpeaking } = call;
  const [now, setNow] = useState(0);
  const [level, setLevel] = useState(0);
  const [talking, setTalking] = useState(false);
  const [muted, setMuted] = useState(false);
  const live = state.status === "live";
  const busy = live || state.status === "connecting" || state.status === "ending";

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      setNow(Date.now());
      setLevel(micLevel());
      setTalking(agentSpeaking());
    }, 100);
    return () => clearInterval(t);
  }, [live, micLevel, agentSpeaking]);

  const seconds = state.startedAt
    ? Math.max(0, ((state.endedAt ?? Math.max(now, state.startedAt)) - state.startedAt) / 1000)
    : 0;
  const last = state.responseMs.at(-1);
  const status = {
    idle: "Ready",
    connecting: "Connecting…",
    live: talking ? `${scenario.agentName} is speaking` : "Listening",
    ending: "Writing the summary…",
    ended: "Call ended",
  }[state.status];

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-2">
        <div className="relative flex size-24 items-center justify-center">
          {live && <span className="animate-pulse-ring absolute size-24 rounded-full bg-[#00a888]/25" />}
          <span
            className="absolute size-24 rounded-full bg-[#338ced]/25 transition-transform duration-100"
            style={{ transform: `scale(${live ? 1 + level * 0.5 : 1})` }}
          />
          <span className="relative flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-[#338ced] to-[#00a888] text-3xl font-semibold text-white">
            {scenario.agentName[0]}
          </span>
        </div>
        <div className="text-center">
          <p className="font-medium">{scenario.agentName}</p>
          <p className="text-muted-foreground text-sm" role="status">
            {status}
          </p>
        </div>
        {state.startedAt !== null && (
          <div className="flex flex-wrap justify-center gap-1.5">
            <Badge variant="outline" className="tabular-nums">
              {fmtDuration(seconds)}
            </Badge>
            {state.mode === "practice" ? (
              <Badge variant="outline">Practice, scripted</Badge>
            ) : (
              last !== undefined && <Badge variant="outline">answered in {fmtMs(last)}</Badge>
            )}
          </div>
        )}
        {busy ? (
          <div className="flex w-full gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              aria-pressed={muted}
              disabled={!live}
              onClick={() => {
                call.setMuted(!muted);
                setMuted(!muted);
              }}
            >
              {muted ? <MicOff /> : <Mic />}
            </Button>
            <Button variant="destructive" className="flex-1" onClick={call.hangUp} disabled={state.status === "ending"}>
              <PhoneOff /> {state.status === "connecting" ? "Cancel" : "Hang up"}
            </Button>
          </div>
        ) : (
          <div className="flex w-full gap-2">
            <Button
              className="flex-1"
              onClick={() => {
                setMuted(false);
                void call.start();
              }}
            >
              <Phone /> {state.status === "ended" ? "Call again" : "Start call"}
            </Button>
            {state.status === "ended" && (
              <Button variant="outline" size="icon" aria-label="Clear this call" onClick={call.reset}>
                <RotateCcw />
              </Button>
            )}
          </div>
        )}
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Headphones className="size-3.5 shrink-0" /> Wear headphones, or it hears itself.
        </p>
      </CardContent>
    </Card>
  );
}

/** Type as the caller (handy in a loud room), or whisper an instruction that only the agent sees. */
function Composer({ onSay, onWhisper }: { onSay: (t: string) => void; onWhisper: (t: string) => void }) {
  const [as, setAs] = useState<"caller" | "whisper">("caller");
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    (as === "caller" ? onSay : onWhisper)(text);
    setText("");
  };
  return (
    <form onSubmit={submit} className="space-y-2 border-t pt-3">
      <Tabs value={as} onValueChange={(v) => setAs(v as "caller" | "whisper")}>
        <TabsList className="h-8">
          <TabsTrigger value="caller" className="text-xs">
            Type as caller
          </TabsTrigger>
          <TabsTrigger value="whisper" className="text-xs">
            Whisper to agent
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={as === "caller" ? "Say it by typing…" : "Only the agent sees this: offer a callback today"}
          aria-label={as === "caller" ? "Message as the caller" : "Instruction for the agent"}
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={!text.trim()}>
          <Send />
        </Button>
      </div>
    </form>
  );
}
