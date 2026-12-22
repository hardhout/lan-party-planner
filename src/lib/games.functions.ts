import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, run } from "./db.server";
import { requireMember } from "./auth.server";
import { applyGame, contributor, gameInput, gameOwner, permissionsOf, propose, REFUSED } from "./contrib.server";
import { canRemove } from "./permissions";
import { searchSteam, steamGame } from "./steam.server";
import type { GameInfo, GameMatch } from "./game-lookup";

const id = z.string().min(1).max(64);

export type Game = {
  id: string; name: string; description: string; genre: string; release_year: number | null;
  min_players: number | null; max_players: number | null; multiplayer_type: string; platform: string;
  install_notes: string; buy_download_url: string; needs_network: number; created_by: string | null;
};

export const listGames = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    requireMember(data.groupId);
    return all<Game>(
      `SELECT id, name, description, genre, release_year, min_players, max_players, multiplayer_type, platform, install_notes, buy_download_url, needs_network, created_by
       FROM games WHERE group_id = ? ORDER BY name COLLATE NOCASE`,
      data.groupId,
    );
  });

export const saveGame = createServerFn({ method: "POST" })
  .inputValidator((d) => gameInput.parse(d))
  .handler(async ({ data }): Promise<{ id: string | null; pending: boolean }> => {
    const { user, outcome } = contributor(data.groupId, "games", data.id ? gameOwner(data.groupId, data.id) : undefined);
    if (outcome === "propose") {
      await propose(data.groupId, user, "games", data.id ?? null, data, data.name);
      return { id: null, pending: true };
    }
    return { id: applyGame(data, user.id), pending: false };
  });

export const deleteGame = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    if (!canRemove(role, permissionsOf(data.groupId).games, user.id, gameOwner(data.groupId, data.id))) throw new Error(REFUSED);
    run("DELETE FROM games WHERE id = ? AND group_id = ?", data.id, data.groupId);
    return { ok: true };
  });

/** Looks a game up on Steam. Returns ok: false when Steam can't be reached, so the form still works offline. */
export const searchGameInfo = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id, term: z.string().trim().min(2).max(80) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: boolean; matches: GameMatch[] }> => {
    contributor(data.groupId, "games");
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
    contributor(data.groupId, "games");
    try {
      return { info: await steamGame(data.appId) };
    } catch (e) {
      console.warn("Steam details failed:", e instanceof Error ? e.message : e);
      return { info: null };
    }
  });
