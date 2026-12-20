import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, now, run, uid } from "./db.server";
import { requireMember, requireOrganizer } from "./auth.server";
import { searchSteam, steamGame } from "./steam.server";
import type { GameInfo, GameMatch } from "./game-lookup";
import { buyDownloadLink } from "./game-fields";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);
const num = z.number().int().min(0).max(9999).nullable();

export type Game = {
  id: string; name: string; description: string; genre: string; release_year: number | null;
  min_players: number | null; max_players: number | null; multiplayer_type: string; platform: string;
  install_notes: string; buy_download_url: string; needs_network: number;
};

export const listGames = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    requireMember(data.groupId);
    return all<Game>(
      `SELECT id, name, description, genre, release_year, min_players, max_players, multiplayer_type, platform, install_notes, buy_download_url, needs_network
       FROM games WHERE group_id = ? ORDER BY name COLLATE NOCASE`,
      data.groupId,
    );
  });

export const saveGame = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      groupId: id, id: id.optional(), name: z.string().trim().min(1).max(120), description: text(2000),
      genre: text(60), releaseYear: num, minPlayers: num, maxPlayers: num, multiplayerType: text(60),
      platform: text(60), installNotes: text(4000), buyDownloadUrl: buyDownloadLink.default(""),
      needsNetwork: z.boolean().default(false),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    const v = [data.name, data.description, data.genre, data.releaseYear, data.minPlayers, data.maxPlayers,
      data.multiplayerType, data.platform, data.installNotes, data.buyDownloadUrl, data.needsNetwork ? 1 : 0] as const;
    if (data.id) {
      run(
        `UPDATE games SET name = ?, description = ?, genre = ?, release_year = ?, min_players = ?, max_players = ?,
         multiplayer_type = ?, platform = ?, install_notes = ?, buy_download_url = ?, needs_network = ? WHERE id = ? AND group_id = ?`,
        ...v, data.id, data.groupId,
      );
      return { id: data.id };
    }
    const gid = uid();
    run(
      `INSERT INTO games (name, description, genre, release_year, min_players, max_players, multiplayer_type,
       platform, install_notes, buy_download_url, needs_network, id, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...v, gid, data.groupId, now(),
    );
    return { id: gid };
  });

export const deleteGame = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    run("DELETE FROM games WHERE id = ? AND group_id = ?", data.id, data.groupId);
    return { ok: true };
  });

/** Looks a game up on Steam. Returns ok: false when Steam can't be reached, so the form still works offline. */
export const searchGameInfo = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id, term: z.string().trim().min(2).max(80) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: boolean; matches: GameMatch[] }> => {
    requireOrganizer(data.groupId);
    try {
      return { ok: true, matches: await searchSteam(data.term) };
    } catch (e) {
      console.warn("Steam search failed:", e instanceof Error ? e.message : e);
      return { ok: false, matches: [] };
    }
  });

export const getGameInfo = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id, appId: z.number().int().min(1).max(99_999_999) }).parse(d))
  .handler(async ({ data }): Promise<{ info: GameInfo | null }> => {
    requireOrganizer(data.groupId);
    try {
      return { info: await steamGame(data.appId) };
    } catch (e) {
      console.warn("Steam details failed:", e instanceof Error ? e.message : e);
      return { info: null };
    }
  });
