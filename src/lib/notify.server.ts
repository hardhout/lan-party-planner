// Decides when and to whom messages go; mail.server.ts handles delivery.
import { sweepFiles } from "./files.server";
import { all, now, one, run } from "./db.server";
import { personalLink } from "./auth.server";
import { sendMail } from "./mail.server";
import { nonResponders } from "./rules";
import type { Area } from "./permissions";

type Person = { id: string; email: string; name: string };
type EventRow = {
  id: string; group_id: string; title: string; starts_at: string; location: string;
  rsvp_deadline: string | null; group_name: string;
};
type PollRow = { id: string; group_id: string; question: string; closes_at: string | null; group_name: string };

const members = (groupId: string) =>
  all<Person>(
    "SELECT u.id, u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?",
    groupId,
  );
const eventRow = (id: string) =>
  one<EventRow>(
    "SELECT e.id, e.group_id, e.title, e.starts_at, e.location, e.rsvp_deadline, g.name AS group_name FROM events e JOIN groups g ON g.id = e.group_id WHERE e.id = ?",
    id,
  );
const pollRow = (id: string) =>
  one<PollRow>(
    "SELECT p.id, p.group_id, p.question, p.closes_at, g.name AS group_name FROM polls p JOIN groups g ON g.id = p.group_id WHERE p.id = ?",
    id,
  );

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: process.env["TZ"] || "UTC" });

export const eventPath = (e: { group_id: string; id: string }) => `/g/${e.group_id}/events/${e.id}`;
export const pollPath = (p: { group_id: string; id: string }) => `/g/${p.group_id}/polls/${p.id}`;

async function sendAll(people: Person[], build: (p: Person) => { subject: string; text: string }) {
  let sent = 0;
  for (const p of people) {
    const m = build(p);
    if ((await sendMail(p.email, m.subject, m.text)) === "sent") sent += 1;
  }
  return { recipients: people.length, sent };
}

export function eventNonResponders(eventId: string, groupId: string): Person[] {
  const answered = all<{ user_id: string }>("SELECT user_id FROM rsvps WHERE event_id = ?", eventId);
  return nonResponders(members(groupId), answered.map((r) => r.user_id));
}
export function pollNonVoters(pollId: string, groupId: string): Person[] {
  const voted = all<{ user_id: string }>("SELECT DISTINCT user_id FROM poll_votes WHERE poll_id = ?", pollId);
  return nonResponders(members(groupId), voted.map((r) => r.user_id));
}

export async function inviteToEvent(eventId: string) {
  const e = eventRow(eventId);
  if (!e) throw new Error("Event not found.");
  return sendAll(members(e.group_id), (p) => ({
    subject: `${e.group_name}: ${e.title}`,
    text: `Hi ${p.name},\n\nYou're invited to ${e.title}.\n\nWhen: ${when(e.starts_at)}${e.location ? `\nWhere: ${e.location}` : ""}${e.rsvp_deadline ? `\nPlease answer by: ${when(e.rsvp_deadline)}` : ""}\n\nLet us know if you're coming:\n${personalLink(p.id, eventPath(e))}`,
  }));
}

export async function remindRsvp(eventId: string) {
  const e = eventRow(eventId);
  if (!e) throw new Error("Event not found.");
  return sendAll(eventNonResponders(e.id, e.group_id), (p) => ({
    subject: `Reminder: are you coming to ${e.title}?`,
    text: `Hi ${p.name},\n\nWe haven't heard from you yet about ${e.title} on ${when(e.starts_at)}.\n\nAnswer with one click:\n${personalLink(p.id, eventPath(e))}`,
  }));
}

export async function announcePoll(pollId: string, onlyNonVoters: boolean) {
  const p = pollRow(pollId);
  if (!p) throw new Error("Poll not found.");
  const people = onlyNonVoters ? pollNonVoters(p.id, p.group_id) : members(p.group_id);
  return sendAll(people, (u) => ({
    subject: `${onlyNonVoters ? "Reminder: " : ""}${p.group_name} needs your vote`,
    text: `Hi ${u.name},\n\n${p.question}${p.closes_at ? `\n\nVoting closes: ${when(p.closes_at)}` : ""}\n\nCast your vote:\n${personalLink(u.id, pollPath(p))}`,
  }));
}

const serversPath = (groupId: string) => `/g/${groupId}/servers`;
const groupName = (groupId: string) => one<{ name: string }>("SELECT name FROM groups WHERE id = ?", groupId)?.name ?? "Your group";

/** Tells the group's organizers that a member asked for access to the LAN-over-internet network. */
export async function notifyAccessRequested(groupId: string, requester: { id: string; name: string }, note: string) {
  const organizers = all<Person>(
    "SELECT u.id, u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.role = 'organizer' AND u.id <> ?",
    groupId, requester.id,
  );
  const group = groupName(groupId);
  return sendAll(organizers, (p) => ({
    subject: `${group}: ${requester.name} asks for network access`,
    text: `Hi ${p.name},\n\n${requester.name} asked for access to the group's network.${note ? `\n\nTheir note: ${note}` : ""}\n\nApprove or decline the request:\n${personalLink(p.id, serversPath(groupId))}`,
  }));
}

/** Tells a member the outcome. The organizer's message stays in the app, since it can hold a setup key. */
export async function notifyAccessDecided(groupId: string, userId: string, approved: boolean) {
  const person = one<Person>("SELECT id, email, name FROM users WHERE id = ?", userId);
  if (!person) return { recipients: 0, sent: 0 };
  const group = groupName(groupId);
  return sendAll([person], (p) => ({
    subject: `${group}: network access ${approved ? "approved" : "declined"}`,
    text: `Hi ${p.name},\n\nYour request for access to the group's network was ${approved ? "approved" : "declined"}.\n\n${approved ? "See how to connect" : "See the details"}:\n${personalLink(p.id, serversPath(groupId))}`,
  }));
}

function unsent(kind: string, refId: string, people: Person[]): Person[] {
  return people.filter((p) => {
    const done = one("SELECT 1 FROM reminder_log WHERE kind = ? AND ref_id = ? AND user_id = ?", kind, refId, p.id);
    if (!done) run("INSERT INTO reminder_log (kind, ref_id, user_id, sent_at) VALUES (?, ?, ?, ?)", kind, refId, p.id, now());
    return !done;
  });
}

/** Automatic reminders, each sent at most once per person. */
const areaPath: Record<Area, string> = { polls: "polls", games: "games", servers: "servers", files: "files", invites: "members" };
const areaNoun: Record<Area, string> = { polls: "a poll", games: "a game", servers: "a server", files: "a file", invites: "an invitation" };

/** Tells the organizers that something a member added is waiting for their approval. */
/** Someone was added to a group by a person they already share a group with: they did nothing, so they are told. */
export async function notifyAdded(groupId: string, userId: string, adderName: string): Promise<void> {
  const group = one<{ name: string }>("SELECT name FROM groups WHERE id = ?", groupId);
  const person = one<Person>("SELECT id, email, name FROM users WHERE id = ?", userId);
  if (!group || !person) return;
  await sendMail(
    person.email,
    `${adderName} added you to ${group.name} on LAN Party Planner`,
    `Hi ${person.name},\n\n${adderName} added you to ${group.name}. You can see its events, games and polls right away:\n${personalLink(person.id, `/g/${groupId}`)}\n\nNot interested? Open Members in that group and choose Leave this group.`,
  );
}

/** Tells the group's organizers and the installation admin that someone became a member through a join link. */
export async function notifyJoinedByLink(groupId: string, userId: string, eventTitle: string | null) {
  const joiner = one<Person>("SELECT id, email, name FROM users WHERE id = ?", userId);
  if (!joiner) return { recipients: 0, sent: 0 };
  const people = all<Person & { organizer: number }>(
    `SELECT u.id, u.email, u.name,
       EXISTS(SELECT 1 FROM memberships m WHERE m.group_id = ? AND m.user_id = u.id AND m.role = 'organizer') AS organizer
     FROM users u WHERE u.id <> ? AND (u.is_admin = 1
       OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id = ? AND m.user_id = u.id AND m.role = 'organizer'))`,
    groupId, userId, groupId,
  );
  const organizers = new Set(people.filter((p) => p.organizer).map((p) => p.id));
  const group = groupName(groupId);
  const via = eventTitle ? `the join link for ${eventTitle}` : "the group's join link";
  return sendAll(people, (p) => ({
    subject: `${group}: ${joiner.name} joined through a link`,
    text: `Hi ${p.name},\n\n${joiner.name} (${joiner.email}) became a member of ${group} through ${via}.\n\nNot someone you expected? Remove them and replace the link, so the old one stops working:\n${personalLink(p.id, organizers.has(p.id) ? `/g/${groupId}/members` : "/admin/groups")}`,
  }));
}

export async function notifyProposal(groupId: string, proposer: { id: string; name: string }, area: Area, title: string) {
  const organizers = all<Person>(
    "SELECT u.id, u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.role = 'organizer' AND u.id <> ?",
    groupId, proposer.id,
  );
  const group = groupName(groupId);
  return sendAll(organizers, (p) => ({
    subject: `${group}: ${proposer.name} suggested ${areaNoun[area]}`,
    text: `Hi ${p.name},\n\n${proposer.name} suggested ${areaNoun[area]}: ${title}\n\nIt stays hidden from the group until an organizer approves it:\n${personalLink(p.id, `/g/${groupId}/${areaPath[area]}`)}`,
  }));
}

export async function notifyProposalDecided(groupId: string, userId: string, area: Area, title: string, approved: boolean, reply: string) {
  const person = one<Person>("SELECT id, email, name FROM users WHERE id = ?", userId);
  if (!person) return { recipients: 0, sent: 0 };
  const group = groupName(groupId);
  return sendAll([person], (p) => ({
    subject: `${group}: your suggestion was ${approved ? "approved" : "declined"}`,
    text: `Hi ${p.name},\n\nAn organizer ${approved ? "approved" : "declined"} what you suggested (${areaNoun[area]}): ${title}${reply ? `\n\nTheir message: ${reply}` : ""}\n\nOpen the group:\n${personalLink(p.id, `/g/${groupId}/${areaPath[area]}`)}`,
  }));
}

export async function runAutomation() {
  const t = now();
  const soon = (hours: number) => new Date(Date.now() + hours * 36e5).toISOString();

  // Answer deadline within 48 hours: remind people who have not answered.
  for (const e of all<{ id: string }>("SELECT id FROM events WHERE rsvp_deadline > ? AND rsvp_deadline <= ?", t, soon(48))) {
    const ev = eventRow(e.id);
    if (!ev) continue;
    await sendAll(unsent("rsvp", ev.id, eventNonResponders(ev.id, ev.group_id)), (p) => ({
      subject: `Reminder: are you coming to ${ev.title}?`,
      text: `Hi ${p.name},\n\nThe deadline to answer for ${ev.title} is ${when(ev.rsvp_deadline ?? ev.starts_at)}.\n\nAnswer with one click:\n${personalLink(p.id, eventPath(ev))}`,
    }));
  }
  // Event starts within 24 hours: remind everyone who is (maybe) coming.
  for (const e of all<{ id: string }>("SELECT id FROM events WHERE starts_at > ? AND starts_at <= ?", t, soon(24))) {
    const ev = eventRow(e.id);
    if (!ev) continue;
    const coming = all<Person>(
      "SELECT u.id, u.email, u.name FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.status IN ('yes','maybe')",
      ev.id,
    );
    await sendAll(unsent("event", ev.id, coming), (p) => ({
      subject: `${ev.title} starts soon`,
      text: `Hi ${p.name},\n\n${ev.title} starts ${when(ev.starts_at)}${ev.location ? ` at ${ev.location}` : ""}.\n\nGames and details:\n${personalLink(p.id, eventPath(ev))}`,
    }));
  }
  // Poll closes within 24 hours: remind people who have not voted.
  for (const row of all<{ id: string }>("SELECT id FROM polls WHERE closes_at > ? AND closes_at <= ?", t, soon(24))) {
    const p = pollRow(row.id);
    if (!p) continue;
    await sendAll(unsent("poll", p.id, pollNonVoters(p.id, p.group_id)), (u) => ({
      subject: `Last chance to vote: ${p.question}`,
      text: `Hi ${u.name},\n\nVoting closes ${when(p.closes_at ?? t)}.\n\n${p.question}\n\nCast your vote:\n${personalLink(u.id, pollPath(p))}`,
    }));
  }
  // Stored files nothing refers to any more.
  sweepFiles();
}

let timer: ReturnType<typeof setInterval> | undefined;
/** Starts the background check once per running server. */
export function ensureScheduler(): void {
  if (timer) return;
  const tick = () => void runAutomation().catch((e) => console.error("Reminder run failed:", e));
  timer = setInterval(tick, 15 * 60_000);
  timer.unref?.();
  setTimeout(tick, 5_000).unref?.();
}
