"use client";

import { PageIntro } from "@/components/page-intro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VoiceAgent } from "@/components/voice/voice-agent";
import { VoiceRecorder } from "@/components/voice/voice-recorder";

export default function ToolboxPage() {
  return (
    <>
      <PageIntro
        title="Toolbox"
        description="Extras that do not use Deepslate. They need an OpenAI, Groq or Anthropic key and are scripted without one."
      />
      <Tabs defaultValue="recorder" className="gap-4">
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="recorder">Analyse a recording</TabsTrigger>
            <TabsTrigger value="classic">The old way: three AIs in a row</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="recorder">
          <VoiceRecorder />
        </TabsContent>
        <TabsContent value="classic">
          <VoiceAgent />
        </TabsContent>
      </Tabs>
    </>
  );
}
