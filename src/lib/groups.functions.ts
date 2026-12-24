import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { baseUrl, requireMember, requireOrganizer, requireUser } from "./auth.server";
import { applyInvite, applyKnown, checkInvite, contributor, deleteProposals, inviteInput, pendingByArea, permissionsOf, propose } from "./contrib.server";
import { knownPeople } from "./groups.server";
import { joinLinkToken } from "./join.server";
import { AREAS, MODES } from "./permissions";

const id = z.string().min(1).max(64);

export const listGroups = createServerFn({ method: "GET" }).handler(async () => {
  const user = requireUser();
  return all<{ id: string; name: string; description: string; role: string; members: number; upcoming: number }>(
    `SELECT g.id, g.name, g.description, m.role,
       (SELECT COUNT(*) FROM memberships x WHERE x.group_id = g.id) AS members,
       (SELECT COUNT(*) FROM events e WHERE e.group_id = g.id AND e.starts_at > ?) AS upcoming
     FROM groups g JOIN memberships m ON m.group_id = g.id AND m.user_id = ? ORDER BY g.name`,
    now(), user.id,
  );
});

export const createGroup = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(500) }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = requireUser();
    const gid = uid();
    run("INSERT INTO groups (id, name, description, created_by, created_at) VALUES (?, ?, ?, ?, ?)",
      gid, data.name, data.description, user.id, now());
    run("INSERT INTO memberships (group_id, user_id, role, joined_at) VALUES (?, ?, 'organizer', ?)", gid, user.id, now());
    return { id: gid };
  });

export const getGroup = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    const group = one<{ id: string; name: string; description: string }>(
      "SELECT id, name, description FROM groups WHERE id = ?", data.groupId,
    );
    if (!group) throw new Error("Group not found.");
    const members = all<{ id: string; name: string; email: string; role: string }>(
      `SELECT u.id, u.name, u.email, m.role FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.role DESC, u.name`,
      data.groupId,
    );
    const organizer = role === "organizer";
    // Organizers see every open invitation; members only the ones they sent themselves.
    const invitations = all<{ id: string; email: string; token: string; expires_at: string }>(
      `SELECT id, email, token, expires_at FROM invitations
       WHERE group_id = ? AND accepted_at IS NULL AND expires_at > ? AND (? OR invited_by = ?) ORDER BY created_at DESC`,
      data.groupId, now(), organizer ? 1 : 0, user.id,
    ).map((i) => ({ id: i.id, email: i.email, expiresAt: i.expires_at, link: `${baseUrl()}/invite/${i.token}` }));
    const waiting = organizer ? pendingByArea(data.groupId) : { polls: 0, games: 0, servers: 0, files: 0, invites: 0 };
    // Only organizers see the group's join link.
    const joinToken = organizer ? joinLinkToken(data.groupId, null) : null;
    const joinLink = joinToken ? `${baseUrl()}/join/${joinToken}` : null;
    return { group, role, members, invitations, permissions: permissionsOf(data.groupId), waiting, joinLink };
  });

/** What members of this group may add themselves, and whether an organizer approves it first. */
export const setMemberPermissions = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, area: z.enum(AREAS), mode: z.enum(MODES) }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    const column = { polls: "member_polls", games: "member_games", servers: "member_servers", files: "member_files", invites: "member_invites" }[data.area];
    run(`UPDATE groups SET ${column} = ? WHERE id = ?`, data.mode, data.groupId);
    return { ok: true };
  });

export const inviteMember = createServerFn({ method: "POST" })
  .inputValidator((d) => inviteInput.parse(d))
  .handler(async ({ data }): Promise<{ pending: boolean; link: string; emailed: boolean }> => {
    const { user, outcome } = contributor(data.groupId, "invites");
    checkInvite(data);
    if (outcome === "propose") {
      await propose(data.groupId, user, "invites", null, data, data.email);
      return { pending: true, link: "", emailed: false };
    }
    return { pending: false, ...(await applyInvite(data, user)) };
  });

/** People the caller shares another group with, for whoever may bring new people into this group. */
export const listKnownPeople = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user } = contributor(data.groupId, "invites");
    return knownPeople(user.id, data.groupId);
  });

/** Makes people from the caller's other groups members here straight away, or asks an organizer first where the group wants that. */
export const addKnownPeople = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, userIds: z.array(id).min(1).max(100) }).parse(d))
  .handler(async ({ data }): Promise<{ added: number; pending: boolean }> => {
    const { user, outcome } = contributor(data.groupId, "invites");
    const known = knownPeople(user.id, data.groupId);
    const people = [...new Set(data.userIds)].map((userId) => known.find((p) => p.id === userId));
    if (people.some((p) => !p)) throw new Error("You can only add people from your other groups who are not in this group yet.");
    for (const p of people) {
      if (!p) continue;
      if (outcome === "propose") await propose(data.groupId, user, "invites", null, { userId: p.id }, p.name);
      else await applyKnown({ groupId: data.groupId, userId: p.id }, user);
    }
    return { added: people.length, pending: outcome === "propose" };
  });

export const revokeInvite = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, inviteId: id }).parse(d))
  .handler(async ({ data }) => {
    // Organizers can withdraw any invitation; members only the ones they sent.
    const { user, role } = requireMember(data.groupId);
    run(
      "DELETE FROM invitations WHERE id = ? AND group_id = ? AND (? OR invited_by = ?)",
      data.inviteId, data.groupId, role === "organizer" ? 1 : 0, user.id,
    );
    return { ok: true };
  });

const organizerCount = (groupId: string) =>
  one<{ n: number }>("SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND role = 'organizer'", groupId)?.n ?? 0;
const roleOf = (groupId: string, userId: string) =>
  one<{ role: string }>("SELECT role FROM memberships WHERE group_id = ? AND user_id = ?", groupId, userId)?.role;

export const setMemberRole = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, userId: id, role: z.enum(["organizer", "member"]) }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    if (data.role === "member" && roleOf(data.groupId, data.userId) === "organizer" && organizerCount(data.groupId) <= 1) {
      throw new Error("A group needs at least one organizer.");
    }
    run("UPDATE memberships SET role = ? WHERE group_id = ? AND user_id = ?", data.role, data.groupId, data.userId);
    return { ok: true };
  });

export const removeMember = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, userId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    if (data.userId !== user.id && role !== "organizer") throw new Error("Only a group organizer can do this.");
    if (roleOf(data.groupId, data.userId) === "organizer" && organizerCount(data.groupId) <= 1) {
      throw new Error("A group needs at least one organizer.");
    }
    run("DELETE FROM memberships WHERE group_id = ? AND user_id = ?", data.groupId, data.userId);
    deleteProposals(data.groupId, data.userId);
    return { ok: true };
  });
