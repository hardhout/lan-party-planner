import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireMember } from "./auth.server";
import { applyGame, applyGameLink, contributor, gameInput, gameLinkInput, permissionsOf, propose, REFUSED } from "./contrib.server";
import { gameLibraryFor, groupGame, groupGames, unlinkGame, type GroupGame } from "./game-library.server";
import { canRemove, contribution, filesWithGame, gameEdit } from "./permissions";
import { LINK_REQUIRED, linkMissing } from "./game-fields";
import { usableFiles } from "./game-library.server";
import { searchSteam, steamGame } from "./steam.server";
import type { GameInfo, GameMatch } from "./game-lookup";

const id = z.string().min(1).max(64);

export type Game = GroupGame;

export const listGames = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }): Promise<Game[]> => {
    requireMember(data.groupId);
    return groupGames(data.groupId);
  });

export const saveGame = createServerFn({ method: "POST" })
  .inputValidator((d) => gameInput.parse(d))
  .handler(async ({ data }): Promise<{ id: string | null; pending: boolean }> => {
    const { user, role } = requireMember(data.groupId);
    const mode = permissionsOf(data.groupId).games;
    let outcome;
    if (data.id) {
      const game = groupGame(data.groupId, data.id);
      if (!game) throw new Error("That game no longer exists.");
      outcome = gameEdit({ custom: game.custom === 1, createdBy: game.created_by }, { id: user.id, isAdmin: user.is_admin === 1, role }, mode);
      if (outcome === "refuse") {
        throw new Error(game.custom === 1 ? "Only the person who added this shared game, or the server admin, can change it." : REFUSED);
      }
    } else {
      outcome = contributor(data.groupId, "games").outcome;
    }
    // Refused here too, so a member hears it now and not only when an organizer approves.
    const custom = data.id ? groupGame(data.groupId, data.id)?.custom === 1 : data.custom;
    if (linkMissing(data.buyDownloadUrl, usableFiles(data.id ?? null, data.groupId, custom, data.fileIds).length)) throw new Error(LINK_REQUIRED);
    if (outcome === "propose") {
      await propose(data.groupId, user, "games", data.id ?? null, data, data.name);
      return { id: null, pending: true };
    }
    return { id: applyGame(data, user.id), pending: false };
  });

/** Custom games other groups on this installation already added, offered while someone types a name in Add a game. */
export const listGameLibrary = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    contributor(data.groupId, "games");
    return gameLibraryFor(data.groupId);
  });

/** Lists an existing custom game in this group too, without typing it in a second time. */
export const addGameFromLibrary = createServerFn({ method: "POST" })
  .inputValidator((d) => gameLinkInput.parse(d))
  .handler(async ({ data }): Promise<{ pending: boolean }> => {
    const { user, role, outcome } = contributor(data.groupId, "games");
    const game = gameLibraryFor(data.groupId).find((g) => g.id === data.gameId);
    if (!game) throw new Error("That game no longer exists, or this group already has it.");
    // Its files come along only where this person may add files to the group.
    const withFiles = filesWithGame(outcome, contribution(role, permissionsOf(data.groupId).files, user.id));
    const fileIds = withFiles ? data.fileIds.filter((fileId) => game.files.some((f) => f.id === fileId)) : [];
    if (outcome === "propose") {
      await propose(data.groupId, user, "games", null, { gameId: data.gameId, fileIds }, game.name);
      return { pending: true };
    }
    applyGameLink({ ...data, fileIds }, user.id);
    return { pending: false };
  });

/** Takes a game off this group's list. It is deleted for good once no group lists it any more. */
export const deleteGame = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }): Promise<{ deleted: boolean }> => {
    const { user, role } = requireMember(data.groupId);
    const game = groupGame(data.groupId, data.id);
    if (!game) return { deleted: false };
    if (!canRemove(role, permissionsOf(data.groupId).games, user.id, game.added_by)) throw new Error(REFUSED);
    return unlinkGame(data.groupId, data.id);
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
