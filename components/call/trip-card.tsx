import { ArrowRight, Hourglass, Plane, TrainFront, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Trip } from "@/lib/trip";

/** The passenger and what happened to their trip. Changes the moment the agent does something. */
export function TripCard({ trip }: { trip: Trip | null }) {
  const now = resolution(trip);
  const s = trip?.solution;
  return (
    <Card className="py-0" aria-live="polite" aria-label="Passenger and resolution">
      <CardContent className="grid p-0 sm:grid-cols-2">
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-muted-foreground text-xs">Passenger</p>
              <p className="truncate text-lg font-semibold">{trip ? trip.passenger || "Unknown caller" : "Waiting…"}</p>
            </div>
            <Badge variant="outline" className="font-mono text-sm tracking-widest">
              {trip?.reference || "------"}
            </Badge>
          </div>
          {trip?.flight ? (
            <div>
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                Berlin <ArrowRight className="text-muted-foreground size-3.5" /> {trip.destination}
                {trip.travellers > 1 && (
                  <span className="text-muted-foreground font-normal">· {trip.travellers} travellers</span>
                )}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">
                <s>
                  {trip.flight}, {trip.departure}
                </s>{" "}
                <span className="text-delta-down">cancelled, strike</span>
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">The booking appears here as soon as the agent finds it.</p>
          )}
        </div>
        <div
          key={now.title}
          className={cn("flex items-start gap-3 border-t p-4 sm:border-t-0 sm:border-l", trip && "animate-filled")}
        >
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-white", now.color)}>
            <now.icon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-muted-foreground text-xs">{now.label}</p>
            <p className="text-lg font-semibold wrap-anywhere">{now.title}</p>
            {now.lines.map((l) => (
              <p key={l} className="text-muted-foreground text-sm wrap-anywhere">
                {l}
              </p>
            ))}
            {trip?.human && s?.kind !== "human" && (
              <p className="mt-1 text-sm">
                Also: ticket {trip.human.ticket}, a person calls back {trip.human.wait}
              </p>
            )}
            {trip?.simulated && <p className="text-muted-foreground/70 mt-2 text-xs">Simulated airline data</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function resolution(trip: Trip | null) {
  const s = trip?.solution;
  if (s?.kind === "flight")
    return {
      icon: Plane,
      color: "bg-[#00a888]",
      label: "Rebooked flight",
      title: s.number,
      lines: [`${s.from} to ${trip!.destination}`, s.departs],
    };
  if (s?.kind === "train")
    return {
      icon: TrainFront,
      color: "bg-[#338ced]",
      label: "Train voucher",
      title: s.code,
      lines: [`To ${trip!.destination}, worth up to €${s.euros}`, "Valid today and tomorrow"],
    };
  if (s?.kind === "human")
    return {
      icon: UserRound,
      color: "bg-[#e76624]",
      label: "Handed to a person",
      title: `Ticket ${s.ticket}`,
      lines: trip?.human ? [`Calls back ${trip.human.wait}`, trip.human.reason] : [],
    };
  return {
    icon: Hourglass,
    color: "bg-muted-foreground/40",
    label: "Resolution",
    title: "Pending",
    lines: [trip ? "The agent is looking for another way" : "New flight, train voucher or a person"],
  };
}
