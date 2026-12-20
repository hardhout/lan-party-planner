import { describe, expect, it } from "vitest";
import { eventCalendar, voiceAvailable, type CalendarEvent } from "@/lib/event-calendar";

const event: CalendarEvent = { id: "party", title: "LAN, party; tonight", description: "Bring games\nBring snacks", location: "Club", starts_at: "2026-12-20T18:00:00Z", ends_at: "2026-12-20T22:00:00Z", voice_url: "https://voice.example.test", messenger_url: "https://chat.example.test" };
describe("event actions", () => {
  it("allows voice only from the start until the end", () => {
    expect(voiceAvailable(event, Date.parse("2026-12-20T17:59:59Z"))).toBe(false);
    expect(voiceAvailable(event, Date.parse(event.starts_at))).toBe(true);
    expect(voiceAvailable(event, Date.parse("2026-12-20T21:59:59Z"))).toBe(true);
    expect(voiceAvailable(event, Date.parse(event.ends_at!))).toBe(false);
  });
  it("exports event times, details, location and links without inviting other people", () => {
    const ics = eventCalendar(event, "http://lan.local/g/group/events/party", "2026-12-20T12:00:00Z");
    expect(ics).toContain("DTSTART:20261220T180000Z\r\nDTEND:20261220T220000Z");
    expect(ics).toContain("SUMMARY:LAN\\, party\\; tonight");
    expect(ics).toContain("Bring games\\nBring snacks");
    expect(ics).toContain("LOCATION:Club");
    expect(ics.replace(/\r\n /g, "")).toContain("Voice channel: https://voice.example.test");
    expect(ics.replace(/\r\n /g, "")).toContain("Messenger group: https://chat.example.test");
    expect(ics).not.toContain("ATTENDEE:");
    expect(ics).toContain("URL:http://lan.local/g/group/events/party");
  });
  it("allows voice for exactly 72 hours after the start when there is no end time", () => {
    const noEnd = { ...event, ends_at: null };
    const start = Date.parse(event.starts_at);
    expect(voiceAvailable(noEnd, start - 1)).toBe(false);
    expect(voiceAvailable(noEnd, start)).toBe(true);
    expect(voiceAvailable(noEnd, start + 72 * 60 * 60 * 1000 - 1)).toBe(true);
    expect(voiceAvailable(noEnd, start + 72 * 60 * 60 * 1000)).toBe(false);
  });
  it("does not invent an end time and folds long Unicode lines safely", () => {
    const ics = eventCalendar({ ...event, ends_at: null, title: "🎮".repeat(50) }, "http://lan.local", event.starts_at);
    expect(ics).not.toContain("DTEND:");
    expect(ics.replace(/\r\n /g, "")).toContain(`SUMMARY:${"🎮".repeat(50)}`);
    expect(ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });
});