export type CalendarEvent = {
  id: string; title: string; description: string; location: string;
  starts_at: string; ends_at: string | null; voice_url: string; messenger_url: string;
};

export function voiceEndsAt(event: Pick<CalendarEvent, "starts_at" | "ends_at">): number {
  return event.ends_at ? Date.parse(event.ends_at) : Date.parse(event.starts_at) + 72 * 60 * 60 * 1000;
}

export function voiceAvailable(event: Pick<CalendarEvent, "starts_at" | "ends_at">, now: number): boolean {
  return now >= Date.parse(event.starts_at) && now < voiceEndsAt(event);
}

const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

// Fold by UTF-8 bytes, without splitting multi-byte characters (RFC 5545).
function fold(line: string): string {
  let result = "", bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > 75) { result += "\r\n "; bytes = 1; }
    result += char; bytes += size;
  }
  return result;
}

export function eventCalendar(event: CalendarEvent, eventUrl: string, generatedAt: string): string {
  const description = [event.description, event.voice_url ? `Voice channel: ${event.voice_url}` : "", event.messenger_url ? `Messenger group: ${event.messenger_url}` : "", eventUrl].filter(Boolean).join("\n\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LAN Party Planner//Events//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${escapeText(event.id)}@lan-party-planner`, `DTSTAMP:${stamp(generatedAt)}`, `DTSTART:${stamp(event.starts_at)}`,
    ...(event.ends_at ? [`DTEND:${stamp(event.ends_at)}`] : []),
    `SUMMARY:${escapeText(event.title)}`, `DESCRIPTION:${escapeText(description)}`, `LOCATION:${escapeText(event.location)}`,
    `URL:${eventUrl}`, "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}