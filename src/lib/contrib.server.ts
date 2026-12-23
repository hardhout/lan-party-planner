// Saving what organizers and members add to a group: games, servers, polls and invitations.
// Where a group wants to approve what members add, it waits in `proposals` and is written to its
// real table only on approval, so the rest of the app never has to filter unapproved content.
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { baseUrl, newToken, requireMember, type Role, type User } from "./auth.server";
import { sendMail } from "./mail.server";
import { announcePoll, notifyAdded, notifyProposal } from "./notify.server";
import { addKnownPerson } from "./groups.server";
import { fileName, fileNote, formatBytes } from "./file-fields";
import { isBlob, proposalBlob, removeBlob } from "./files.server";
import { addFile, groupFile, linkFile, setFileNote } from "./library.server";
import { addGame, gameFileCount, groupGame, linkGame, setGameDetails, setGameFiles, usableFiles } from "./game-library.server";
import { buyDownloadLink, genreList, LINK_REQUIRED, linkMissing, maxPlayers } from "./game-fields";
import { SERVER_REACH, SERVER_STATUSES, serverAddress, statusLabel } from "./server-fields";
import { asMode, contribution, type Area, type Outcome, type Permissions } from "./permissions";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);
const num = z.number().int().min(0).max(9999).nullable();

/** What a game's card shows; the same fields whichever group, or the admin, saves them. */
export const gameDetails = z.object({
  name: z.string().trim().min(1).max(120), description: text(2000),
  genre: genreList, releaseYear: num, minPlayers: num, maxPlayers, multiplayerType: text(60),
  platform: text(60), installNotes: text(4000), buyDownloadUrl: buyDownloadLink.default(""),
  needsNetwork: z.boolean().default(false),
});
const fileIds = z.array(id).max(30).default([]);
/**
 * `custom` (not from Steam) counts only for a new game: other groups on this installation can then add it too.
 * `fileIds` are the shared files that belong to a custom game.
 */
export const gameInput = gameDetails.extend({ groupId: id, id: id.optional(), custom: z.boolean().default(false), fileIds });
/** A custom game that already exists on this installation, to be listed in one more group, with the files of it to bring along. */
export const gameLinkInput = z.object({ groupId: id, gameId: id, fileIds });
export type GameLinkInput = z.infer<typeof gameLinkInput>;
export const serverInput = z.object({
  groupId: id, id: id.optional(), name: z.string().trim().min(1).max(120), gameId: id.nullable(),
  address: serverAddress, joinPassword: text(200), status: z.enum(SERVER_STATUSES), reach: z.enum(SERVER_REACH),
  notes: text(2000), hidden: z.boolean().default(false),
});
export const pollInput = z.object({
  groupId: id, eventId: id.nullable(), question: z.string().trim().min(1).max(200),
  mode: z.enum(["single", "multiple", "preference"]), closesAt: z.string().datetime().nullable(),
  options: z.array(z.string().trim().min(1).max(120)).min(2).max(40), notify: z.boolean(),
});
export const inviteInput = z.object({ groupId: id, email: z.string().trim().toLowerCase().email().max(200) });
/** A file that is already on disk under `blob`; the upload route writes it there before anything is saved here. */
export const fileInput = z.object({
  groupId: id, name: fileName, note: fileNote,
  size: z.number().int().min(1), blob: z.string().refine(isBlob),
});
/** A new description for a file that is already shared. Its name and its contents never change. */
export const fileNoteInput = z.object({ groupId: id, id, note: fileNote });
/** A file that is already in the installation's library, to be listed in one more group. */
export const fileLinkInput = z.object({ groupId: id, fileId: id });
export type FileLinkInput = z.infer<typeof fileLinkInput>;
export type FileInput = z.infer<typeof fileInput>;
export type FileNoteInput = z.infer<typeof fileNoteInput>;
/** Someone the sender shares another group with, to be made a member without an invitation. */
export const knownInput = z.object({ groupId: id, userId: id });
export type KnownInput = z.infer<typeof knownInput>;
export type GameInput = z.infer<typeof gameInput>;
export type ServerInput = z.infer<typeof serverInput>;
export type PollInput = z.infer<typeof pollInput>;
export type InviteInput = z.infer<typeof inviteInput>;

type Actor = { id: string; name: string };
export const REFUSED = "Only a group organizer can do this.";
const MAX_WAITING = 30;

export function permissionsOf(groupId: string): Permissions {
  const row = one<{ member_polls: string; member_games: string; member_servers: string; member_files: string; member_invites: string }>(
    "SELECT member_polls, member_games, member_servers, member_files, member_invites FROM groups WHERE id = ?", groupId,
  );
  return {
    polls: asMode(row?.member_polls), games: asMode(row?.member_games),
    servers: asMode(row?.member_servers), files: asMode(row?.member_files), invites: asMode(row?.member_invites),
  };
}

/** The signed-in member and what happens to what they send: saved now, waiting for an organizer, or refused. */
export function contributor(groupId: string, area: Area, ownerId?: string | null): { user: User; role: Role; outcome: Outcome } {
  const { user, role } = requireMember(groupId);
  const outcome = contribution(role, permissionsOf(groupId)[area], user.id, ownerId);
  if (outcome === "refuse") throw new Error(REFUSED);
  return { user, role, outcome };
}

/** Servers read from a panel belong to the organizers, whoever connected it. */
export function serverOwner(groupId: string, serverId: string): string | null {
  const row = one<{ created_by: string | null; host_id: string | null }>(
    "SELECT created_by, host_id FROM servers WHERE id = ? AND group_id = ?", serverId, groupId,
  );
  return row && !row.host_id ? row.created_by : null;
}

export function applyGame(data: GameInput, userId: string): string {
  const existing = data.id ? groupGame(data.groupId, data.id) : undefined;
  if (data.id && !existing) throw new Error("That game no longer exists.");
  const custom = existing ? existing.custom === 1 : data.custom;
  const files = usableFiles(data.id ?? null, data.groupId, custom, data.fileIds);
  if (linkMissing(data.buyDownloadUrl, files.length)) throw new Error(LINK_REQUIRED);
  const gameId = data.id ? setGameDetails(data.id, data) : addGame(data, userId);
  if (custom) setGameFiles(gameId, files, userId);
  return gameId;
}
export const applyGameLink = (data: GameLinkInput, userId: string): string => linkGame(data.groupId, data.gameId, userId, data.fileIds);

/** The admin changes a game's details from Administration; the files that belong to it stay as they are. */
export function applyLibraryGame(gameId: string, data: z.infer<typeof gameDetails>): string {
  if (linkMissing(data.buyDownloadUrl, gameFileCount(gameId))) throw new Error(LINK_REQUIRED);
  return setGameDetails(gameId, data);
}
const fileNames = (ids: string[]): string =>
  ids.map((fileId) => one<{ name: string }>("SELECT name FROM files WHERE id = ?", fileId)?.name).filter(Boolean).join(", ");

export function checkServer(data: ServerInput): void {
  if (data.gameId && !groupGame(data.groupId, data.gameId)) {
    throw new Error("That game is not in this group's library.");
  }
}
export function applyServer(data: ServerInput, userId: string): string {
  checkServer(data);
  const v = [data.name, data.gameId, data.address, data.joinPassword, data.status, data.reach, data.notes] as const;
  if (data.id) {
    const row = one<{ host_id: string | null }>("SELECT host_id FROM servers WHERE id = ? AND group_id = ?", data.id, data.groupId);
    if (!row) throw new Error("That server no longer exists.");
    if (row.host_id) {
      // The panel owns the name, address, status and reach; an organizer adds the rest.
      run(
        "UPDATE servers SET game_id = ?, join_password = ?, notes = ?, hidden = ? WHERE id = ? AND group_id = ?",
        data.gameId, data.joinPassword, data.notes, data.hidden ? 1 : 0, data.id, data.groupId,
      );
    } else {
      run(
        "UPDATE servers SET name = ?, game_id = ?, address = ?, join_password = ?, status = ?, reach = ?, notes = ? WHERE id = ? AND group_id = ?",
        ...v, data.id, data.groupId,
      );
    }
    return data.id;
  }
  const sid = uid();
  run(
    "INSERT INTO servers (name, game_id, address, join_password, status, reach, notes, id, group_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ...v, sid, data.groupId, userId, now(),
  );
  return sid;
}

export function checkPoll(data: PollInput): void {
  if (data.eventId && !one("SELECT 1 FROM events WHERE id = ? AND group_id = ?", data.eventId, data.groupId)) {
    throw new Error("Event not found.");
  }
}
export async function applyPoll(data: PollInput, userId: string): Promise<string> {
  checkPoll(data);
  const pid = uid();
  run(
    "INSERT INTO polls (id, group_id, event_id, question, mode, closes_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    pid, data.groupId, data.eventId, data.question, data.mode, data.closesAt, userId, now(),
  );
  data.options.forEach((label, i) =>
    run("INSERT INTO poll_options (id, poll_id, label, position) VALUES (?, ?, ?, ?)", uid(), pid, label, i),
  );
  if (data.notify) await announcePoll(pid, false);
  return pid;
}

export function checkInvite(data: InviteInput): void {
  const already = one(
    "SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND u.email = ?",
    data.groupId, data.email,
  );
  if (already) throw new Error("This person is already a member.");
}
export async function applyInvite(data: InviteInput, inviter: Actor): Promise<{ link: string; emailed: boolean }> {
  checkInvite(data);
  run("DELETE FROM invitations WHERE group_id = ? AND email = ? AND accepted_at IS NULL", data.groupId, data.email);
  const token = newToken();
  run(
    "INSERT INTO invitations (id, group_id, email, token, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid(), data.groupId, data.email, token, inviter.id, now(), new Date(Date.now() + 14 * 864e5).toISOString(),
  );
  const group = one<{ name: string }>("SELECT name FROM groups WHERE id = ?", data.groupId);
  const link = `${baseUrl()}/invite/${token}`;
  const status = await sendMail(
    data.email,
    `${inviter.name} invited you to ${group?.name ?? "a group"} on LAN Party Planner`,
    `Hi,\n\n${inviter.name} invited you to join ${group?.name ?? "a group"}, where LAN parties get planned: dates, games and who's coming.\n\nAccept the invitation (valid for 14 days):\n${link}`,
  );
  return { link, emailed: status === "sent" };
}

export async function applyKnown(data: KnownInput, adder: Actor): Promise<void> {
  addKnownPerson(data.groupId, adder.id, data.userId);
  await notifyAdded(data.groupId, data.userId, adder.name);
}

export const applyFile = (data: FileInput, userId: string): string => addFile(data, userId);
export const applyFileLink = (data: FileLinkInput, userId: string): string => linkFile(data.groupId, data.fileId, userId);
export const applyFileNote = (data: FileNoteInput): string => setFileNote(data.groupId, data.id, data.note);

/** Who uploaded a file this group lists; only they, and organizers, may change its description. */
export const fileOwner = (groupId: string, fileId: string): string | null => groupFile(groupId, fileId)?.created_by ?? null;

/** Keeps what a member sent until an organizer approves or declines it, and tells the organizers. */
export async function propose(groupId: string, user: Actor, area: Area, targetId: string | null, payload: unknown, title: string) {
  // A newer change to the same thing replaces the one still waiting.
  if (targetId) {
    run("DELETE FROM proposals WHERE group_id = ? AND user_id = ? AND area = ? AND target_id = ? AND status = 'pending'", groupId, user.id, area, targetId);
  }
  const waiting = one<{ n: number }>(
    "SELECT COUNT(*) AS n FROM proposals WHERE group_id = ? AND user_id = ? AND status = 'pending'", groupId, user.id,
  )?.n ?? 0;
  if (waiting >= MAX_WAITING) throw new Error("You already have a lot waiting for approval. Wait for an organizer to go through it first.");
  run(
    "INSERT INTO proposals (id, group_id, user_id, area, target_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid(), groupId, user.id, area, targetId, JSON.stringify(payload), now(),
  );
  await notifyProposal(groupId, user, area, title);
}

export type ProposalRow = { id: string; group_id: string; user_id: string; area: Area; target_id: string | null; payload: string };

const parsed = (p: ProposalRow): Record<string, unknown> => {
  const raw: unknown = JSON.parse(p.payload);
  return { ...(typeof raw === "object" && raw !== null ? raw : {}), groupId: p.group_id };
};

/** Writes an approved proposal to its real table, on behalf of the member who sent it. */
export async function applyProposal(p: ProposalRow): Promise<void> {
  const proposer = one<Actor>("SELECT id, name FROM users WHERE id = ?", p.user_id);
  if (!proposer) throw new Error("The person who sent this no longer has an account.");
  const raw = parsed(p);
  if (p.area === "games" && !p.target_id && "gameId" in raw) applyGameLink(gameLinkInput.parse(raw), proposer.id);
  else if (p.area === "games") applyGame(gameInput.parse(raw), proposer.id);
  else if (p.area === "servers") applyServer({ ...serverInput.parse(raw), hidden: false }, proposer.id);
  else if (p.area === "polls") await applyPoll(pollInput.parse(raw), proposer.id);
  else if (p.area === "files" && p.target_id) applyFileNote(fileNoteInput.parse({ ...raw, id: p.target_id }));
  else if (p.area === "files" && "fileId" in raw) applyFileLink(fileLinkInput.parse(raw), proposer.id);
  else if (p.area === "files") applyFile(fileInput.parse(raw), proposer.id);
  else if ("userId" in raw) await applyKnown(knownInput.parse(raw), proposer);
  else await applyInvite(inviteInput.parse(raw), proposer);
}

const pollModes = { single: "Pick exactly one", multiple: "Pick any number", preference: "Rate every choice" } as const;

/** A readable summary of a proposal for the people who review it. */
export function describeProposal(p: ProposalRow): { title: string; details: [string, string][] } {
  let raw: Record<string, unknown>;
  try {
    raw = parsed(p);
  } catch {
    return { title: "Unreadable suggestion", details: [] };
  }
  const rows = (pairs: [string, string | number | null | undefined][]) =>
    pairs.filter((r): r is [string, string | number] => r[1] !== null && r[1] !== undefined && r[1] !== "").map(([k, v]): [string, string] => [k, String(v)]);
  if (p.area === "games" && !p.target_id && "gameId" in raw) {
    const l = gameLinkInput.safeParse(raw);
    const g = l.success ? one<{ name: string; genre: string; description: string }>("SELECT name, genre, description FROM games WHERE id = ? AND custom = 1", l.data.gameId) : undefined;
    if (!g) return { title: "A game that no longer exists", details: [] };
    return { title: g.name, details: rows([["From", "A custom game that already exists on this installation"], ["Genre", g.genre], ["Description", g.description], ["Files to add to this group too", l.success ? fileNames(l.data.fileIds) : ""]]) };
  }
  if (p.area === "games") {
    const g = gameInput.safeParse(raw);
    if (!g.success) return { title: "Unreadable suggestion", details: [] };
    const d = g.data;
    return {
      title: d.name,
      details: rows([
        ["Shared", !p.target_id && d.custom ? "Custom game: other groups on this installation can add it too" : ""],
        ["Genre", d.genre], ["Released", d.releaseYear], ["Minimum players", d.minPlayers], ["Maximum players", d.maxPlayers],
        ["Multiplayer", d.multiplayerType], ["Platform", d.platform], ["Description", d.description],
        ["Buy or download link", d.buyDownloadUrl], ["Files to download", fileNames(d.fileIds)], ["Needs LAN over internet", d.needsNetwork ? "Yes" : ""], ["How to install", d.installNotes],
      ]),
    };
  }
  if (p.area === "servers") {
    const s = serverInput.safeParse(raw);
    if (!s.success) return { title: "Unreadable suggestion", details: [] };
    const d = s.data;
    const game = d.gameId ? groupGame(p.group_id, d.gameId)?.name : "";
    return {
      title: d.name,
      details: rows([
        ["Address", d.address], ["Password", d.joinPassword], ["Game", game], ["Status", statusLabel[d.status]],
        ["Reach", d.reach === "network" ? "Only over LAN over internet" : "Open on the internet"], ["Notes", d.notes],
      ]),
    };
  }
  if (p.area === "polls") {
    const q = pollInput.safeParse(raw);
    if (!q.success) return { title: "Unreadable suggestion", details: [] };
    const d = q.data;
    return {
      title: d.question,
      details: rows([
        ["Choices", d.options.join(", ")], ["How people vote", pollModes[d.mode]],
        ["Voting closes", d.closesAt], ["On approval", d.notify ? "Everyone in the group is emailed a link to vote" : ""],
      ]),
    };
  }
  if (p.area === "files" && p.target_id) {
    const n = fileNoteInput.safeParse({ ...raw, id: p.target_id });
    const name = groupFile(p.group_id, p.target_id)?.name;
    if (!n.success) return { title: "Unreadable suggestion", details: [] };
    return { title: name ?? "A file that was removed", details: [["New description", n.data.note || "(no description)"]] };
  }
  if (p.area === "files" && "fileId" in raw) {
    const l = fileLinkInput.safeParse(raw);
    const f = l.success ? one<{ name: string; size: number; note: string }>("SELECT name, size, note FROM files WHERE id = ?", l.data.fileId) : undefined;
    if (!f) return { title: "A file that is no longer in the library", details: [] };
    return { title: f.name, details: rows([["From", "A file that is already stored on this installation"], ["Size", formatBytes(f.size)], ["Description", f.note]]) };
  }
  if (p.area === "files") {
    const f = fileInput.safeParse(raw);
    if (!f.success) return { title: "Unreadable suggestion", details: [] };
    return { title: f.data.name, details: rows([["Size", formatBytes(f.data.size)], ["Description", f.data.note]]) };
  }
  if (p.area === "invites" && "userId" in raw) {
    const k = knownInput.safeParse(raw);
    const person = k.success ? one<{ name: string }>("SELECT name FROM users WHERE id = ?", k.data.userId) : undefined;
    return { title: person?.name ?? "Someone who no longer has an account", details: [["How", "Added straight away as a member, without an invitation"]] };
  }
  const i = inviteInput.safeParse(raw);
  return { title: i.success ? i.data.email : "Unreadable suggestion", details: [] };
}

export const pendingByArea = (groupId: string): Record<Area, number> => {
  const out: Record<Area, number> = { polls: 0, games: 0, servers: 0, files: 0, invites: 0 };
  const rows = all<{ area: Area; n: number }>(
    `SELECT p.area, COUNT(*) AS n FROM proposals p JOIN memberships m ON m.group_id = p.group_id AND m.user_id = p.user_id
     WHERE p.group_id = ? AND p.status = 'pending' GROUP BY p.area`,
    groupId,
  );
  for (const r of rows) if (r.area in out) out[r.area] = r.n;
  return out;
};

/** Removes what a member sent (one suggestion, or all of theirs in a group) together with any file uploaded for it. */
export function deleteProposals(groupId: string, userId: string, proposalId: string | null = null): void {
  const rows = all<{ area: string; payload: string }>(
    "SELECT area, payload FROM proposals WHERE group_id = ? AND user_id = ? AND (? IS NULL OR id = ?)",
    groupId, userId, proposalId, proposalId,
  );
  for (const r of rows) removeBlob(proposalBlob(r));
  run("DELETE FROM proposals WHERE group_id = ? AND user_id = ? AND (? IS NULL OR id = ?)", groupId, userId, proposalId, proposalId);
}
