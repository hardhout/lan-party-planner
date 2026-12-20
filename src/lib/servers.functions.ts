import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, one, run, uid } from "./db.server";
import { requireMember, requireOrganizer } from "./auth.server";
import { notifyAccessDecided, notifyAccessRequested } from "./notify.server";
import {
  canRequestAccess, networkLink, SERVER_REACH, SERVER_STATUSES, serverAddress,
  type AccessStatus, type ServerReach, type ServerStatus,
} from "./server-fields";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);

export type Server = {
  id: string; name: string; address: string; join_password: string; status: ServerStatus; reach: ServerReach;
  notes: string; game_id: string | null; game_name: string | null;
};
export type Network = { name: string; instructions: string; download_url: string };
export type MyRequest = { status: AccessStatus; note: string; reply: string; created_at: string; decided_at: string | null };
export type AccessRequest = MyRequest & { id: string; name: string; email: string };

const networkOf = (groupId: string) =>
  one<Network>("SELECT name, instructions, download_url FROM networks WHERE group_id = ?", groupId) ?? null;

export const getServers = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    const servers = all<Server>(
      `SELECT s.id, s.name, s.address, s.join_password, s.status, s.reach, s.notes, s.game_id, g.name AS game_name
       FROM servers s LEFT JOIN games g ON g.id = s.game_id
       WHERE s.group_id = ? ORDER BY s.name COLLATE NOCASE`,
      data.groupId,
    );
    const myRequest = one<MyRequest>(
      "SELECT status, note, reply, created_at, decided_at FROM network_requests WHERE group_id = ? AND user_id = ?",
      data.groupId, user.id,
    ) ?? null;
    // Only organizers see other people's requests; a reply can hold a personal setup key.
    const requests = role === "organizer"
      ? all<AccessRequest>(
          `SELECT r.id, u.name, u.email, r.status, r.note, r.reply, r.created_at, r.decided_at
           FROM network_requests r JOIN users u ON u.id = r.user_id
           JOIN memberships m ON m.group_id = r.group_id AND m.user_id = r.user_id
           WHERE r.group_id = ? ORDER BY r.status = 'pending' DESC, r.created_at DESC`,
          data.groupId,
        )
      : [];
    return { role, servers, network: networkOf(data.groupId), myRequest, requests };
  });

export const saveServer = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      groupId: id, id: id.optional(), name: z.string().trim().min(1).max(120), gameId: id.nullable(),
      address: serverAddress, joinPassword: text(200), status: z.enum(SERVER_STATUSES), reach: z.enum(SERVER_REACH),
      notes: text(2000),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    if (data.gameId && !one("SELECT 1 FROM games WHERE id = ? AND group_id = ?", data.gameId, data.groupId)) {
      throw new Error("That game is not in this group's library.");
    }
    const v = [data.name, data.gameId, data.address, data.joinPassword, data.status, data.reach, data.notes] as const;
    if (data.id) {
      run(
        "UPDATE servers SET name = ?, game_id = ?, address = ?, join_password = ?, status = ?, reach = ?, notes = ? WHERE id = ? AND group_id = ?",
        ...v, data.id, data.groupId,
      );
      return { id: data.id };
    }
    const sid = uid();
    run(
      "INSERT INTO servers (name, game_id, address, join_password, status, reach, notes, id, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ...v, sid, data.groupId, now(),
    );
    return { id: sid };
  });

export const deleteServer = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    run("DELETE FROM servers WHERE id = ? AND group_id = ?", data.id, data.groupId);
    return { ok: true };
  });

/** Describes the group's LAN-over-internet network. Saving an empty name switches it off. */
export const saveNetwork = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, name: text(80), instructions: text(4000), downloadUrl: networkLink }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    if (!data.name) {
      run("DELETE FROM networks WHERE group_id = ?", data.groupId);
      return { configured: false };
    }
    run(
      `INSERT INTO networks (group_id, name, instructions, download_url) VALUES (?, ?, ?, ?)
       ON CONFLICT(group_id) DO UPDATE SET name = excluded.name, instructions = excluded.instructions, download_url = excluded.download_url`,
      data.groupId, data.name, data.instructions, data.downloadUrl,
    );
    return { configured: true };
  });

export const requestAccess = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, note: text(500) }).parse(d))
  .handler(async ({ data }) => {
    const { user } = requireMember(data.groupId);
    const current = one<{ status: AccessStatus }>(
      "SELECT status FROM network_requests WHERE group_id = ? AND user_id = ?", data.groupId, user.id,
    )?.status ?? null;
    if (!networkOf(data.groupId)) throw new Error("This group has no network set up yet.");
    if (!canRequestAccess(true, current)) {
      throw new Error(current === "approved" ? "You already have access." : "Your request is already waiting for an organizer.");
    }
    run(
      `INSERT INTO network_requests (id, group_id, user_id, note, status, reply, created_at, decided_at) VALUES (?, ?, ?, ?, 'pending', '', ?, NULL)
       ON CONFLICT(group_id, user_id) DO UPDATE SET note = excluded.note, status = 'pending', reply = '', created_at = excluded.created_at, decided_at = NULL`,
      uid(), data.groupId, user.id, data.note, now(),
    );
    const mail = await notifyAccessRequested(data.groupId, user, data.note);
    return { emailed: mail.sent > 0 };
  });

export const decideAccess = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, requestId: id, status: z.enum(["approved", "declined"]), reply: text(2000) }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    const request = one<{ user_id: string; status: AccessStatus }>(
      "SELECT user_id, status FROM network_requests WHERE id = ? AND group_id = ?", data.requestId, data.groupId,
    );
    if (!request) throw new Error("Request not found.");
    run(
      "UPDATE network_requests SET status = ?, reply = ?, decided_at = ? WHERE id = ? AND group_id = ?",
      data.status, data.reply, now(), data.requestId, data.groupId,
    );
    // Email only when the outcome changes, not when an organizer edits their message.
    if (request.status !== data.status) await notifyAccessDecided(data.groupId, request.user_id, data.status === "approved");
    return { ok: true };
  });
