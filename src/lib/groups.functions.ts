import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { baseUrl, newToken, requireMember, requireOrganizer, requireUser } from "./auth.server";
import { sendMail } from "./mail.server";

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
    const { role } = requireMember(data.groupId);
    const group = one<{ id: string; name: string; description: string }>(
      "SELECT id, name, description FROM groups WHERE id = ?", data.groupId,
    );
    if (!group) throw new Error("Group not found.");
    const members = all<{ id: string; name: string; email: string; role: string }>(
      `SELECT u.id, u.name, u.email, m.role FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.role DESC, u.name`,
      data.groupId,
    );
    const invitations =
      role === "organizer"
        ? all<{ id: string; email: string; token: string; expires_at: string }>(
            "SELECT id, email, token, expires_at FROM invitations WHERE group_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY created_at DESC",
            data.groupId, now(),
          ).map((i) => ({ id: i.id, email: i.email, expiresAt: i.expires_at, link: `${baseUrl()}/invite/${i.token}` }))
        : [];
    return { group, role, members, invitations };
  });

export const inviteMember = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, email: z.string().trim().toLowerCase().email().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const inviter = requireOrganizer(data.groupId);
    const already = one(
      "SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND u.email = ?",
      data.groupId, data.email,
    );
    if (already) throw new Error("This person is already a member.");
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
  });

export const revokeInvite = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, inviteId: id }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    run("DELETE FROM invitations WHERE id = ? AND group_id = ?", data.inviteId, data.groupId);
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
    return { ok: true };
  });
