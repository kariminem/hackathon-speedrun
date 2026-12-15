"use client";

import { usePathname } from "next/navigation";
import { DeepslateBadge } from "@/components/call/deepslate-badge";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { NAV } from "@/lib/nav";

export function SiteHeader() {
  const pathname = usePathname();
  const page = NAV.find((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)));
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-medium">{page?.title ?? "Call Studio"}</h1>
      </div>
      <DeepslateBadge />
    </header>
  );
}
