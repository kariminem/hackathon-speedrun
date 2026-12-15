"use client";

import { useHealth } from "@/components/provider-badge";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Are calls real or scripted? Always visible, so nobody demos the script by accident. */
export function DeepslateBadge() {
  const health = useHealth();
  if (!health) return null;
  const { live, missing } = health.deepslate;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="gap-1.5 font-normal">
          <span className={live ? "size-1.5 rounded-full bg-[#53c556]" : "size-1.5 rounded-full bg-[#d28e05]"} />
          {live ? "Deepslate live" : "Practice mode"}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        {live
          ? "Calls use your Deepslate credit."
          : missing.length
            ? `Calls follow a script. Missing in .env.local: ${missing.join(", ")}`
            : "Calls follow a script because AI_PROVIDER=mock is set."}
      </TooltipContent>
    </Tooltip>
  );
}
