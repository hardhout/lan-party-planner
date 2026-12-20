import { useEffect, useState } from "react";
import { CalendarPlus, Headphones, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { eventCalendar, voiceAvailable, voiceEndsAt, type CalendarEvent } from "@/lib/event-calendar";

export function EventActions({ event, groupId }: { event: CalendarEvent; groupId: string }) {
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setClock(Date.now());
    update();
    // Re-evaluate exactly at the boundaries, and when a background tab returns.
    const timers = [Date.parse(event.starts_at), voiceEndsAt(event)].map((time) => {
      const delay = time - Date.now();
      return delay >= 0 && delay < 2_147_483_647 ? setTimeout(update, delay + 1) : undefined;
    });
    const interval = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      timers.forEach((timer) => clearTimeout(timer)); clearInterval(interval);
      document.removeEventListener("visibilitychange", update); window.removeEventListener("focus", update);
    };
  }, [event.starts_at, event.ends_at]);
  const active = clock !== null && voiceAvailable(event, clock);
  const voiceHint = clock !== null && clock >= voiceEndsAt(event) ? "Voice access for this event has ended." : event.ends_at ? "Available only during the event." : "Available from the event start for 72 hours.";
  return (
    <div className="flex flex-wrap gap-2">
      {event.voice_url ? active ? (
        <Button asChild variant="outline" size="sm"><a href={event.voice_url} target="_blank" rel="noopener noreferrer"><Headphones className="h-4 w-4" aria-hidden /> Join voice channel</a></Button>
      ) : <span title={voiceHint}><Button variant="outline" size="sm" disabled><Headphones className="h-4 w-4" aria-hidden /> Join voice channel</Button><span className="sr-only">{voiceHint}</span></span> : null}
      {event.messenger_url ? <Button asChild variant="outline" size="sm"><a href={event.messenger_url} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" aria-hidden /> Join messenger group</a></Button> : null}
      <Button variant="outline" size="sm" onClick={() => {
        const url = new URL(`/g/${encodeURIComponent(groupId)}/events/${encodeURIComponent(event.id)}`, window.location.origin).href;
        const blob = new Blob([eventCalendar(event, url, new Date().toISOString())], { type: "text/calendar;charset=utf-8" });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl; link.download = `lan-party-${event.id}.ics`;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
      }}><CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar</Button>
    </div>
  );
}