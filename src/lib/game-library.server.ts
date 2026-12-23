// The installation's games. Every game is stored once, in `games`; `group_games` says which groups list it.
// A game filled in from Steam belongs to the one group that added it. A custom game is shared: other
// groups add it instead of typing it in again, and all of them show the same details.
// `game_files` says which shared files belong to a custom game (its installer, a patch).
import { all, now, one, run, uid } from "./db.server";
import { linkFile } from "./library.server";

export type GameDetails = {
  name: string; description: string; genre: string; releaseYear: number | null; minPlayers: number | null;
  maxPlayers: number | null; multiplayerType: string; platform: string; installNotes: string;
  buyDownloadUrl: string; needsNetwork: boolean;
};
export type GameRow = {
  id: string; name: string; description: string; genre: string; release_year: number | null;
  min_players: number | null; max_players: number | null; multiplayer_type: string; platform: string;
  install_notes: string; buy_download_url: string; needs_network: number; custom: number; created_by: string | null;
};
const COLS = `g.id, g.name, g.description, g.genre, g.release_year, g.min_players, g.max_players, g.multiplayer_type,
  g.platform, g.install_notes, g.buy_download_url, g.needs_network, g.custom, g.created_by`;

const values = (d: GameDetails) => [d.name, d.description, d.genre, d.releaseYear, d.minPlayers, d.maxPlayers,
  d.multiplayerType, d.platform, d.installNotes, d.buyDownloadUrl, d.needsNetwork ? 1 : 0] as const;

/** A file that belongs to a game. The download link is there only when the group looking at it lists the file. */
export type GameFile = { id: string; name: string; size: number; token: string | null; in_group: number };
type GameFileRow = GameFile & { game_id: string };

/** Files of the given games, as one group sees them. */
function filesOf(groupId: string, where: string, ...params: string[]): Map<string, GameFile[]> {
  const rows = all<GameFileRow>(
    `SELECT gf.game_id, f.id, f.name, f.size,
       CASE WHEN x.file_id IS NULL THEN NULL ELSE f.token END AS token, x.file_id IS NOT NULL AS in_group
     FROM game_files gf JOIN files f ON f.id = gf.file_id JOIN games g ON g.id = gf.game_id
     LEFT JOIN group_files x ON x.file_id = f.id AND x.group_id = ?
     WHERE ${where} ORDER BY f.name COLLATE NOCASE`,
    groupId, ...params,
  );
  const out = new Map<string, GameFile[]>();
  for (const { game_id, ...file } of rows) out.set(game_id, [...(out.get(game_id) ?? []), file]);
  return out;
}

export type GroupGame = GameRow & {
  /** Who added it to this group (may take it off again), how many groups list it, and the files that belong to it. */
  added_by: string | null; groups: number; files: GameFile[];
};

export function groupGames(groupId: string): GroupGame[] {
  const files = filesOf(groupId, "g.custom = 1 AND EXISTS (SELECT 1 FROM group_games gg WHERE gg.game_id = g.id AND gg.group_id = ?)", groupId);
  return all<Omit<GroupGame, "files">>(
    `SELECT ${COLS}, gg.added_by, (SELECT COUNT(*) FROM group_games x WHERE x.game_id = g.id) AS groups
     FROM group_games gg JOIN games g ON g.id = gg.game_id WHERE gg.group_id = ? ORDER BY g.name COLLATE NOCASE`,
    groupId,
  ).map((g) => ({ ...g, files: files.get(g.id) ?? [] }));
}

/** A game as one group lists it. */
export function groupGame(groupId: string, gameId: string): { name: string; custom: number; created_by: string | null; added_by: string | null } | undefined {
  return one(
    `SELECT g.name, g.custom, g.created_by, gg.added_by FROM group_games gg JOIN games g ON g.id = gg.game_id
     WHERE gg.group_id = ? AND gg.game_id = ?`,
    groupId, gameId,
  );
}

/**
 * Which of the asked-for files may belong to a game: files the saving group lists, and files that already
 * belong to it. Only custom games have files; anything else is left out without a fuss.
 */
export function usableFiles(gameId: string | null, groupId: string, custom: boolean, fileIds: string[]): string[] {
  if (!custom) return [];
  return [...new Set(fileIds)].filter((fileId) =>
    one("SELECT 1 FROM group_files WHERE group_id = ? AND file_id = ?", groupId, fileId)
    || (gameId !== null && one("SELECT 1 FROM game_files WHERE game_id = ? AND file_id = ?", gameId, fileId)));
}

/** Makes exactly these files belong to the game. The files themselves stay where they are. */
export function setGameFiles(gameId: string, fileIds: string[], userId: string): void {
  const keep = new Set(fileIds);
  for (const row of all<{ file_id: string }>("SELECT file_id FROM game_files WHERE game_id = ?", gameId)) {
    if (!keep.has(row.file_id)) run("DELETE FROM game_files WHERE game_id = ? AND file_id = ?", gameId, row.file_id);
  }
  for (const fileId of keep) {
    run("INSERT OR IGNORE INTO game_files (game_id, file_id, added_by, added_at) VALUES (?, ?, ?, ?)", gameId, fileId, userId, now());
  }
}

export const gameFileCount = (gameId: string): number =>
  one<{ n: number }>("SELECT COUNT(*) AS n FROM game_files WHERE game_id = ?", gameId)?.n ?? 0;

/** Adds a new game to a group. A custom game exists once per installation, so a second one by the same name is refused. */
export function addGame(data: GameDetails & { groupId: string; custom: boolean }, userId: string): string {
  if (data.custom && one("SELECT 1 FROM games WHERE custom = 1 AND name = ? COLLATE NOCASE", data.name)) {
    throw new Error("A custom game with this name already exists here. Pick it from the suggestions under the name instead.");
  }
  const gid = uid();
  run(
    `INSERT INTO games (name, description, genre, release_year, min_players, max_players, multiplayer_type, platform,
     install_notes, buy_download_url, needs_network, id, custom, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ...values(data), gid, data.custom ? 1 : 0, userId, now(),
  );
  run("INSERT INTO group_games (group_id, game_id, added_by, added_at) VALUES (?, ?, ?, ?)", data.groupId, gid, userId, now());
  return gid;
}

/** The details belong to the game, so every group that lists it shows the same ones. */
export function setGameDetails(gameId: string, data: GameDetails): string {
  if (!one("SELECT 1 FROM games WHERE id = ?", gameId)) throw new Error("That game no longer exists.");
  run(
    `UPDATE games SET name = ?, description = ?, genre = ?, release_year = ?, min_players = ?, max_players = ?,
     multiplayer_type = ?, platform = ?, install_notes = ?, buy_download_url = ?, needs_network = ? WHERE id = ?`,
    ...values(data), gameId,
  );
  return gameId;
}

/**
 * Lists a custom game that already exists in one more group. Nothing is copied. The files of the game
 * that were asked for are listed in that group too.
 */
export function linkGame(groupId: string, gameId: string, userId: string, fileIds: string[] = []): string {
  if (!one("SELECT 1 FROM games WHERE id = ? AND custom = 1", gameId)) throw new Error("That game is no longer available to add.");
  run("INSERT OR IGNORE INTO group_games (group_id, game_id, added_by, added_at) VALUES (?, ?, ?, ?)", groupId, gameId, userId, now());
  for (const fileId of new Set(fileIds)) {
    if (one("SELECT 1 FROM game_files WHERE game_id = ? AND file_id = ?", gameId, fileId)) linkFile(groupId, fileId, userId);
  }
  return gameId;
}

/** Deletes a game for every group, with what still waits for approval about it. Events and servers let go of it. */
export function destroyGame(gameId: string): void {
  run(
    `DELETE FROM proposals WHERE area = 'games'
     AND (target_id = ? OR CASE WHEN json_valid(payload) THEN json_extract(payload, '$.gameId') END = ?)`,
    gameId, gameId,
  );
  run("DELETE FROM games WHERE id = ?", gameId);
}

/** Takes a game off one group's list, events and servers included. Once no group lists it, the game is deleted. */
export function unlinkGame(groupId: string, gameId: string): { deleted: boolean } {
  run("DELETE FROM group_games WHERE group_id = ? AND game_id = ?", groupId, gameId);
  run("DELETE FROM event_games WHERE game_id = ? AND event_id IN (SELECT id FROM events WHERE group_id = ?)", gameId, groupId);
  run("UPDATE servers SET game_id = NULL WHERE game_id = ? AND group_id = ?", gameId, groupId);
  run("DELETE FROM proposals WHERE group_id = ? AND area = 'games' AND target_id = ?", groupId, gameId);
  const left = one<{ n: number }>("SELECT COUNT(*) AS n FROM group_games WHERE game_id = ?", gameId)?.n ?? 0;
  if (left > 0) return { deleted: false };
  destroyGame(gameId);
  return { deleted: true };
}

export type LibraryGame = {
  id: string; name: string; genre: string; description: string; min_players: number | null; max_players: number | null;
  files: GameFile[];
};

/** Custom games a group does not list yet, with their files. No names of people: they may belong to other groups. */
export function gameLibraryFor(groupId: string): LibraryGame[] {
  const files = filesOf(groupId, "g.custom = 1 AND NOT EXISTS (SELECT 1 FROM group_games gg WHERE gg.game_id = g.id AND gg.group_id = ?)", groupId);
  return all<Omit<LibraryGame, "files">>(
    `SELECT g.id, g.name, g.genre, g.description, g.min_players, g.max_players FROM games g
     WHERE g.custom = 1 AND NOT EXISTS (SELECT 1 FROM group_games gg WHERE gg.game_id = g.id AND gg.group_id = ?)
     ORDER BY g.name COLLATE NOCASE`,
    groupId,
  ).map((g) => ({ ...g, files: (files.get(g.id) ?? []).map((f) => ({ ...f, token: null })) }));
}

export type AdminGame = GameRow & { by: string | null; groups: string | null; group_count: number; files: string | null; file_count: number };

/** Every game on the installation, with the groups that list it and the files that belong to it, for the admin. */
export function allGames(): AdminGame[] {
  return all<AdminGame>(
    `SELECT ${COLS}, u.name AS by, (SELECT COUNT(*) FROM group_games x WHERE x.game_id = g.id) AS group_count,
       (SELECT group_concat(name, ', ') FROM (SELECT gr.name FROM group_games gg JOIN groups gr ON gr.id = gg.group_id
         WHERE gg.game_id = g.id ORDER BY gr.name COLLATE NOCASE)) AS groups,
       (SELECT COUNT(*) FROM game_files x WHERE x.game_id = g.id) AS file_count,
       (SELECT group_concat(name, ', ') FROM (SELECT f.name FROM game_files gf JOIN files f ON f.id = gf.file_id
         WHERE gf.game_id = g.id ORDER BY f.name COLLATE NOCASE)) AS files
     FROM games g LEFT JOIN users u ON u.id = g.created_by ORDER BY g.name COLLATE NOCASE`,
  );
}

/** The admin says whether a game is custom (shared with every group) or not. A game several groups list stays shared. */
export function setCustom(gameId: string, custom: boolean): void {
  const groups = one<{ n: number }>("SELECT COUNT(*) AS n FROM group_games WHERE game_id = ?", gameId)?.n ?? 0;
  if (!custom && groups > 1) throw new Error("Several groups list this game, so it stays a shared custom game.");
  run("UPDATE games SET custom = ? WHERE id = ?", custom ? 1 : 0, gameId);
  // Only custom games have files of their own.
  if (!custom) run("DELETE FROM game_files WHERE game_id = ?", gameId);
}
