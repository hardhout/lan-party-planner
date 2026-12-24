import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, getSetting, setSetting } from "./db.server";
import { baseUrl, requireAdmin } from "./auth.server";
import { allGroups, joinAsOrganizer } from "./groups.server";
import { joinLinkToken } from "./join.server";
import { destroyFile } from "./library.server";
import { applyLibraryGame, gameDetails } from "./contrib.server";
import { allGames, destroyGame, setCustom } from "./game-library.server";
import { recentOutbox, sendMail, smtpConfig, type SmtpConfig } from "./mail.server";

const id = z.string().min(1).max(64);

export const getAdmin = createServerFn({ method: "GET" }).handler(async () => {
  const admin = requireAdmin();
  const c = smtpConfig();
  return {
    smtp: c ? { host: c.host, port: c.port, secure: c.secure, user: c.user, from: c.from, hasPassword: !!c.pass } : null,
    savedBaseUrl: getSetting("base_url") ?? "",
    effectiveBaseUrl: baseUrl(),
    outbox: recentOutbox(),
    groups: allGroups(admin.id).map((g) => {
      const t = joinLinkToken(g.id, null);
      return { ...g, joinLink: t ? `${baseUrl()}/join/${t}` : null };
    }),
    // Every game, so the admin can say which are custom (shared) and keep those up to date.
    games: allGames(),
    // The whole file library, with the groups that list each file.
    files: all<{ id: string; name: string; size: number; downloads: number; created_at: string; by: string | null; groups: string | null; games: string | null }>(
      `SELECT f.id, f.name, f.size, f.downloads, f.created_at, u.name AS by,
         (SELECT group_concat(name, ', ') FROM (SELECT g.name FROM group_files gf JOIN groups g ON g.id = gf.group_id
           WHERE gf.file_id = f.id ORDER BY g.name COLLATE NOCASE)) AS groups,
         (SELECT group_concat(name, ', ') FROM (SELECT ga.name FROM game_files x JOIN games ga ON ga.id = x.game_id
           WHERE x.file_id = f.id ORDER BY ga.name COLLATE NOCASE)) AS games
       FROM files f LEFT JOIN users u ON u.id = f.created_by ORDER BY f.name COLLATE NOCASE`,
    ),
  };
});

/** The installation admin can step into any group as an organizer; they then show in its member list. */
export const joinGroupAsAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    const admin = requireAdmin();
    joinAsOrganizer(data.groupId, admin.id);
    return { ok: true };
  });

/** Deletes a file from the library for every group; its download link stops working. */
export const deleteLibraryFile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    requireAdmin();
    destroyFile(data.id);
    return { ok: true };
  });

/** Marks a game as custom, which shares it with every group, or as not custom while one group at most lists it. */
export const setGameCustom = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id, custom: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    requireAdmin();
    setCustom(data.id, data.custom);
    return { custom: data.custom };
  });

/** Changes a game's details for every group that lists it. */
export const saveLibraryGame = createServerFn({ method: "POST" })
  .inputValidator((d) => gameDetails.extend({ id }).parse(d))
  .handler(async ({ data }) => {
    requireAdmin();
    applyLibraryGame(data.id, data);
    return { ok: true };
  });

/** Deletes a game for every group; events and servers that used it let go of it. */
export const deleteLibraryGame = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    requireAdmin();
    destroyGame(data.id);
    return { ok: true };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      baseUrl: z.string().trim().max(200).refine((v) => v === "" || /^https?:\/\//.test(v), "Start with http:// or https://"),
      host: z.string().trim().max(200), port: z.number().int().min(1).max(65535), secure: z.boolean(),
      user: z.string().trim().max(200), pass: z.string().max(500), from: z.string().trim().max(200),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    requireAdmin();
    setSetting("base_url", data.baseUrl);
    // An empty password field keeps the password that is already saved.
    const pass = data.pass || smtpConfig()?.pass || "";
    const cfg: SmtpConfig = { host: data.host, port: data.port, secure: data.secure, user: data.user, pass, from: data.from };
    setSetting("smtp", JSON.stringify(cfg));
    return { ok: true };
  });

export const sendTestEmail = createServerFn({ method: "POST" }).handler(async () => {
  const admin = requireAdmin();
  const status = await sendMail(
    admin.email,
    "LAN Party Planner test email",
    `Hi ${admin.name},\n\nEmail sending works. Invitations and reminders will be delivered from now on.`,
  );
  return { status };
});
