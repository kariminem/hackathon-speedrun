"use client";

import { useState } from "react";
import { LeadWorkflow } from "@/components/agent/lead-workflow";
import { ToolAgent } from "@/components/agent/tool-agent";
import { PageIntro } from "@/components/page-intro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AgentPage() {
  const [tab, setTab] = useState("workflow");
  return (
    <>
      <PageIntro
        title="Agents"
        description="Two patterns. Workflow: code fixes the steps and the LLM fills in the fuzzy parts (most reliable for demos). Tool agent: the model picks tools in a loop (most flexible)."
      />
      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="workflow">Lead → proposal workflow</TabsTrigger>
            <TabsTrigger value="agent">Tool-calling agent</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="workflow">
          <LeadWorkflow />
        </TabsContent>
        <TabsContent value="agent">
          <ToolAgent />
        </TabsContent>
      </Tabs>
    </>
  );
}
