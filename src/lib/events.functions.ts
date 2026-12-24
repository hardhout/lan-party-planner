import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { baseUrl, requireMember, requireOrganizer } from "./auth.server";
import { joinLinkToken } from "./join.server";
import { eventNonResponders, inviteToEvent, remindRsvp } from "./notify.server";
import { eventLink, invitationImage } from "./event-fields";
import { refreshStale } from "./panels/sync.server";

const id = z.string().min(1).max(64);
const iso = z.string().datetime();

type EventRow = {
  id: string; group_id: string; title: string; description: string; kind: string; location: string;
  starts_at: string; ends_at: string | null; rsvp_deadline: string | null;
  voice_url: string; messenger_url: string;
};
const COLS = "id, group_id, title, description, kind, location, starts_at, ends_at, rsvp_deadline, voice_url, messenger_url";

export const listEvents = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user } = requireMember(data.groupId);
    return all<EventRow & { yes: number; maybe: number; my_status: string | null }>(
      `SELECT ${COLS},
        (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = events.id AND r.status = 'yes') AS yes,
        (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = events.id AND r.status = 'maybe') AS maybe,
        (SELECT status FROM rsvps r WHERE r.event_id = events.id AND r.user_id = ?) AS my_status
       FROM events WHERE group_id = ? ORDER BY starts_at DESC`,
      user.id, data.groupId,
    );
  });

const eventInput = z.object({
  groupId: id, id: id.optional(), title: z.string().trim().min(1).max(120), description: z.string().trim().max(4000),
  kind: z.enum(["physical", "online", "hybrid"]), location: z.string().trim().max(200),
  startsAt: iso, endsAt: iso.nullable(), rsvpDeadline: iso.nullable(),
  voiceUrl: eventLink, messengerUrl: eventLink, invitationImage,
});

export const saveEvent = createServerFn({ method: "POST" })
  .inputValidator((d) => eventInput.parse(d))
  .handler(async ({ data }) => {
    const user = requireOrganizer(data.groupId);
    const v = [data.title, data.description, data.kind, data.location, data.startsAt, data.endsAt, data.rsvpDeadline, data.voiceUrl, data.messengerUrl, data.invitationImage] as const;
    if (data.id) {
      run(
        "UPDATE events SET title = ?, description = ?, kind = ?, location = ?, starts_at = ?, ends_at = ?, rsvp_deadline = ?, voice_url = ?, messenger_url = ?, invitation_image = ? WHERE id = ? AND group_id = ?",
        ...v, data.id, data.groupId,
      );
      return { id: data.id };
    }
    const eid = uid();
    run(
      "INSERT INTO events (title, description, kind, location, starts_at, ends_at, rsvp_deadline, voice_url, messenger_url, invitation_image, id, group_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ...v, eid, data.groupId, user.id, now(),
    );
    return { id: eid };
  });

function loadEvent(eventId: string): EventRow {
  const e = one<EventRow>(`SELECT ${COLS} FROM events WHERE id = ?`, eventId);
  if (!e) throw new Error("Event not found.");
  return e;
}

export const getEvent = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ eventId: id }).parse(d))
  .handler(async ({ data }) => {
    const event = loadEvent(data.eventId);
    const { user, role } = requireMember(event.group_id);
    const image = one<{ invitation_image: string }>("SELECT invitation_image FROM events WHERE id = ?", event.id)?.invitation_image ?? "";
    const rsvps = all<{ user_id: string; name: string; status: string }>(
      "SELECT r.user_id, u.name, r.status FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? ORDER BY u.name",
      event.id,
    );
    const games = all<{ id: string; name: string; genre: string; install_notes: string; needs_network: number; max_players: number | null }>(
      "SELECT g.id, g.name, g.genre, g.install_notes, g.needs_network, g.max_players FROM event_games eg JOIN games g ON g.id = eg.game_id WHERE eg.event_id = ? ORDER BY g.name COLLATE NOCASE",
      event.id,
    );
    refreshStale(event.group_id);
    const servers = all<{ id: string; name: string; address: string; status: string; reach: string; game_name: string }>(
      `SELECT s.id, s.name, s.address, s.status, s.reach, g.name AS game_name
       FROM event_games eg JOIN servers s ON s.game_id = eg.game_id JOIN games g ON g.id = s.game_id
       WHERE eg.event_id = ? AND s.group_id = ? AND s.hidden = 0 ORDER BY g.name COLLATE NOCASE, s.name COLLATE NOCASE`,
      event.id, event.group_id,
    );
    const networkName = one<{ name: string }>("SELECT name FROM networks WHERE group_id = ?", event.group_id)?.name ?? "";
    const polls = all<{ id: string; question: string; closes_at: string | null; voted: number }>(
      `SELECT p.id, p.question, p.closes_at,
        EXISTS(SELECT 1 FROM poll_votes v WHERE v.poll_id = p.id AND v.user_id = ?) AS voted
       FROM polls p WHERE p.event_id = ? ORDER BY p.created_at`,
      user.id, event.id,
    );
    const joinToken = role === "organizer" ? joinLinkToken(event.group_id, event.id) : null;
    return {
      joinLink: joinToken ? `${baseUrl()}/join/${joinToken}` : null,
      event: { ...event, invitation_image: image }, role, rsvps, games, polls, servers, networkName,
      myStatus: rsvps.find((r) => r.user_id === user.id)?.status ?? null,
      waitingFor: eventNonResponders(event.id, event.group_id).map((p) => p.name),
    };
  });

export const setRsvp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ eventId: id, status: z.enum(["yes", "no", "maybe"]) }).parse(d))
  .handler(async ({ data }) => {
    const event = loadEvent(data.eventId);
    const { user } = requireMember(event.group_id);
    run(
      `INSERT INTO rsvps (event_id, user_id, status, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
      event.id, user.id, data.status, now(),
    );
    return { ok: true };
  });

export const setEventGames = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ eventId: id, gameIds: z.array(id).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const event = loadEvent(data.eventId);
    requireOrganizer(event.group_id);
    run("DELETE FROM event_games WHERE event_id = ?", event.id);
    for (const gameId of data.gameIds) {
      run(
        "INSERT OR IGNORE INTO event_games (event_id, game_id) SELECT ?, game_id FROM group_games WHERE game_id = ? AND group_id = ?",
        event.id, gameId, event.group_id,
      );
    }
    return { ok: true };
  });

export const deleteEvent = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ eventId: id }).parse(d))
  .handler(async ({ data }) => {
    const event = loadEvent(data.eventId);
    requireOrganizer(event.group_id);
    run("DELETE FROM events WHERE id = ?", event.id);
    return { groupId: event.group_id };
  });

/** "invite" emails everyone in the group; "remind" emails only people who have not answered. */
export const emailEvent = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ eventId: id, kind: z.enum(["invite", "remind"]) }).parse(d))
  .handler(async ({ data }) => {
    const event = loadEvent(data.eventId);
    requireOrganizer(event.group_id);
    return data.kind === "invite" ? inviteToEvent(event.id) : remindRsvp(event.id);
  });
