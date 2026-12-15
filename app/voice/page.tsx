"use client";

import { useState } from "react";
import { PageIntro } from "@/components/page-intro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RealtimePanel } from "@/components/voice/realtime-panel";
import { VoiceAgent } from "@/components/voice/voice-agent";
import { VoiceRecorder } from "@/components/voice/voice-recorder";

export default function VoicePage() {
  const [tab, setTab] = useState("agent");
  return (
    <>
      <PageIntro
        title="Voice AI"
        description="Three building blocks: a turn-based voice agent, a recorder with transcription + call analysis, and a realtime WebSocket audio pipe for speech-to-speech APIs."
      />
      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="agent">Voice agent</TabsTrigger>
            <TabsTrigger value="recorder">Recorder & transcription</TabsTrigger>
            <TabsTrigger value="realtime">Realtime (WebSocket)</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="agent">
          <VoiceAgent />
        </TabsContent>
        <TabsContent value="recorder">
          <VoiceRecorder />
        </TabsContent>
        <TabsContent value="realtime">
          <RealtimePanel />
        </TabsContent>
      </Tabs>
    </>
  );
}
