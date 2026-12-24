// Join links: one per group and one per event, kept until an organizer or the admin replaces or turns them off.
import { createHash, randomBytes } from "node:crypto";
import { now, one, run, uid } from "./db.server";
import { joinLinkOpen } from "./join-links";

export type JoinTarget = {
  groupId: string; groupName: string; eventId: string | null; eventTitle: string | null; startsAt: string | null;
};
export type JoinLinkAction = "create" | "replace" | "off";

/** Where a link leads, or null when it does not exist (any more) or its event is more than 2 days over. */
export function findJoinLink(token: string, at = Date.now()): JoinTarget | null {
  const row = one<{ group_id: string; group_name: string; event_id: string | null; title: string | null; starts_at: string | null; ends_at: string | null }>(
    `SELECT l.group_id, g.name AS group_name, l.event_id, e.title, e.starts_at, e.ends_at
     FROM join_links l JOIN groups g ON g.id = l.group_id LEFT JOIN events e ON e.id = l.event_id WHERE l.token = ?`,
    token,
  );
  if (!row) return null;
  if (row.event_id && (!row.starts_at || !joinLinkOpen({ starts_at: row.starts_at, ends_at: row.ends_at }, at))) return null;
  return { groupId: row.group_id, groupName: row.group_name, eventId: row.event_id, eventTitle: row.title, startsAt: row.starts_at };
}

/** The current link's token for a group (eventId null) or one of its events. */
export function joinLinkToken(groupId: string, eventId: string | null): string | null {
  const row = eventId
    ? one<{ token: string }>("SELECT token FROM join_links WHERE group_id = ? AND event_id = ?", groupId, eventId)
    : one<{ token: string }>("SELECT token FROM join_links WHERE group_id = ? AND event_id IS NULL", groupId);
  return row?.token ?? null;
}

/** Creates the link (keeping one that exists), replaces it so the old address stops working, or turns it off. */
export function changeJoinLink(groupId: string, eventId: string | null, action: JoinLinkAction, userId: string): string | null {
  if (!one("SELECT 1 FROM groups WHERE id = ?", groupId)) throw new Error("Group not found.");
  if (eventId && !one("SELECT 1 FROM events WHERE id = ? AND group_id = ?", eventId, groupId)) throw new Error("Event not found.");
  const current = joinLinkToken(groupId, eventId);
  if (action === "create" && current) return current;
  if (eventId) run("DELETE FROM join_links WHERE group_id = ? AND event_id = ?", groupId, eventId);
  else run("DELETE FROM join_links WHERE group_id = ? AND event_id IS NULL", groupId);
  if (action === "off") return null;
  const token = randomBytes(24).toString("base64url");
  run("INSERT INTO join_links (id, group_id, event_id, token, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    uid(), groupId, eventId, token, userId, now());
  return token;
}

/** Makes someone a member through a link. False when they were in the group already. */
export function joinThrough(target: JoinTarget, userId: string): boolean {
  if (one("SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?", target.groupId, userId)) return false;
  run("INSERT INTO memberships (group_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)", target.groupId, userId, now());
  // An email invitation still waiting for this person is no longer needed.
  run(
    "DELETE FROM invitations WHERE group_id = ? AND accepted_at IS NULL AND email = (SELECT email FROM users WHERE id = ?)",
    target.groupId, userId,
  );
  return true;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export type Signup = { joinToken: string; email: string; name: string; passwordHash: string };

/**
 * A brand-new person asked to join through a link. Nothing becomes an account or a membership until they open the
 * confirmation link sent to their email address; only that link's hash is kept.
 */
export function startSignup(signup: Signup, hours = 24): string {
  run("DELETE FROM join_signups WHERE expires_at <= ? OR (email = ? AND join_token = ?)", now(), signup.email, signup.joinToken);
  const token = randomBytes(32).toString("base64url");
  run(
    "INSERT INTO join_signups (token_hash, join_token, email, name, password_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    sha(token), signup.joinToken, signup.email, signup.name, signup.passwordHash, new Date(Date.now() + hours * 36e5).toISOString(),
  );
  return token;
}

/** The waiting sign-up behind a confirmation link, while it is valid. `take` uses it up. */
export function findSignup(token: string, take = false): Signup | null {
  const row = one<{ join_token: string; email: string; name: string; password_hash: string }>(
    "SELECT join_token, email, name, password_hash FROM join_signups WHERE token_hash = ? AND expires_at > ?", sha(token), now(),
  );
  if (!row) return null;
  if (take) run("DELETE FROM join_signups WHERE token_hash = ?", sha(token));
  return { joinToken: row.join_token, email: row.email, name: row.name, passwordHash: row.password_hash };
}
