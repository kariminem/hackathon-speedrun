import { CallConsole } from "@/components/call/call-console";
import { PageIntro } from "@/components/page-intro";

export default function LiveCallPage() {
  return (
    <>
      <PageIntro
        title="Live call"
        description="Talk to an AI phone agent. It looks things up, fills in the form and opens the case while you speak."
      />
      <CallConsole />
    </>
  );
}
