import { ListChecks, Phone, Wrench, type LucideIcon } from "lucide-react";

/** Single source of truth for navigation. Add a page = add a line here. */
export const NAV: { title: string; href: string; icon: LucideIcon }[] = [
  { title: "Live call", href: "/", icon: Phone },
  { title: "Calls", href: "/calls", icon: ListChecks },
  { title: "Toolbox", href: "/lab", icon: Wrench },
];
