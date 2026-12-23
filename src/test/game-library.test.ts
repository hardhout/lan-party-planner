// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { gameEdit } from "@/lib/permissions";

async function install(prepare?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "lpp-games-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  prepare?.(dir);
  vi.resetModules();
  const db = (await import("@/lib/db.server")).getDb();
  return {
    db,
    games: await import("@/lib/game-library.server"),
    close() {
      db.close();
      if (previous === undefined) delete process.env["DATA_DIR"];
      else process.env["DATA_DIR"] = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
const people = `INSERT INTO users VALUES ('admin', 'a@example.test', 'Admin', NULL, 1, 't'), ('bo', 'b@example.test', 'Bo', NULL, 0, 't');
  INSERT INTO groups (id, name, created_by, created_at) VALUES ('g1', 'One', 'admin', 't'), ('g2', 'Two', 'bo', 't');`;
const details = {
  name: "Old LAN Game", description: "", genre: "FPS", releaseYear: 2003, minPlayers: 2, maxPlayers: 16,
  multiplayerType: "LAN", platform: "Windows", installNotes: "", buyDownloadUrl: "", needsNetwork: true,
};

describe("who may change a game's details", () => {
  const organizer = { id: "org", isAdmin: false, role: "organizer" } as const;
  const member = { id: "m", isAdmin: false, role: "member" } as const;
  it("lets only the server admin and whoever added it change a shared custom game", () => {
    expect(gameEdit({ custom: true, createdBy: "m" }, organizer, "open")).toBe("refuse");
    expect(gameEdit({ custom: true, createdBy: "m" }, { ...member, id: "other" }, "open")).toBe("refuse");
    expect(gameEdit({ custom: true, createdBy: "m" }, { ...member, id: "boss", isAdmin: true }, "off")).toBe("apply");
    expect(gameEdit({ custom: true, createdBy: "org" }, organizer, "off")).toBe("apply");
    expect(gameEdit({ custom: true, createdBy: "m" }, member, "open")).toBe("apply");
    expect(gameEdit({ custom: true, createdBy: "m" }, member, "review")).toBe("propose");
  });
  it("keeps the group's own rules for games that are not custom", () => {
    expect(gameEdit({ custom: false, createdBy: "m" }, organizer, "off")).toBe("apply");
    expect(gameEdit({ custom: false, createdBy: "m" }, member, "review")).toBe("propose");
    expect(gameEdit({ custom: false, createdBy: "org" }, member, "open")).toBe("refuse");
  });
});

it("shares a custom game between groups, keeps Steam games to their group, and deletes a game with its last group", async () => {
  const app = await install();
  try {
    app.db.exec(people);
    const custom = app.games.addGame({ ...details, groupId: "g1", custom: true }, "admin");
    const steam = app.games.addGame({ ...details, name: "Steam Game", groupId: "g1", custom: false }, "admin");

    expect(app.games.gameLibraryFor("g1")).toEqual([]);
    expect(app.games.gameLibraryFor("g2").map((g) => g.id)).toEqual([custom]);
    expect(() => app.games.linkGame("g2", steam, "bo")).toThrow("no longer available");
    expect(() => app.games.addGame({ ...details, name: "old lan game", groupId: "g2", custom: true }, "bo")).toThrow("already exists here");

    app.games.linkGame("g2", custom, "bo");
    app.games.linkGame("g2", custom, "bo");
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM games").get()).toMatchObject({ n: 2 });
    expect(app.games.groupGame("g2", custom)).toMatchObject({ created_by: "admin", added_by: "bo", custom: 1 });
    expect(() => app.games.setCustom(custom, false)).toThrow("stays a shared custom game");

    // One change shows in both groups.
    app.games.setGameDetails(custom, { ...details, genre: "RTS, Co-op" });
    expect(app.games.groupGames("g2").map((g) => [g.genre, g.groups])).toEqual([["RTS, Co-op", 2]]);

    // Leaving one group clears that group's events and servers only.
    app.db.exec(`INSERT INTO events (id, group_id, title, starts_at, created_by, created_at) VALUES ('e1', 'g1', 'E', 't', 'admin', 't'), ('e2', 'g2', 'E', 't', 'bo', 't');
      INSERT INTO event_games VALUES ('e1', '${custom}'), ('e2', '${custom}');
      INSERT INTO servers (id, group_id, game_id, name, address, created_at) VALUES ('s2', 'g2', '${custom}', 'S', '10.0.0.1', 't');`);
    expect(app.games.unlinkGame("g1", custom)).toEqual({ deleted: false });
    expect(app.db.prepare("SELECT event_id FROM event_games").all()).toEqual([{ event_id: "e2" }]);
    expect(app.db.prepare("SELECT game_id FROM servers WHERE id = 's2'").get()).toEqual({ game_id: custom });

    app.db.prepare("INSERT INTO proposals (id, group_id, user_id, area, payload, created_at) VALUES ('p', 'g1', 'admin', 'games', ?, 't')").run(JSON.stringify({ gameId: custom }));
    expect(app.games.unlinkGame("g2", custom)).toEqual({ deleted: true });
    expect(app.db.prepare("SELECT game_id FROM servers WHERE id = 's2'").get()).toEqual({ game_id: null });
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM proposals").get()).toMatchObject({ n: 0 });
    expect(app.games.allGames().map((g) => [g.name, g.custom, g.groups])).toEqual([["Steam Game", 0, "One"]]);
  } finally {
    app.close();
  }
});

it("keeps every existing game in its group, not shared, with its events and servers, when games move into the library", async () => {
  const app = await install((dir) => {
    const old = new DatabaseSync(join(dir, "lan-party-planner.db"));
    old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT, is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
      CREATE TABLE games (
        id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT '',
        release_year INTEGER, min_players INTEGER, max_players INTEGER,
        multiplayer_type TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL DEFAULT '',
        install_notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL, buy_download_url TEXT NOT NULL DEFAULT '', needs_network INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE events (id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'physical', location TEXT NOT NULL DEFAULT '', starts_at TEXT NOT NULL, ends_at TEXT, rsvp_deadline TEXT, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
      CREATE TABLE event_games (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE, PRIMARY KEY (event_id, game_id));
      CREATE TABLE servers (id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, game_id TEXT REFERENCES games(id) ON DELETE SET NULL, name TEXT NOT NULL, address TEXT NOT NULL, join_password TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'online', reach TEXT NOT NULL DEFAULT 'internet', notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      ${people}
      INSERT INTO games (id, group_id, name, genre, install_notes, created_at, created_by, buy_download_url, needs_network)
        VALUES ('a', 'g1', 'Alpha', 'RTS', 'unzip', 't1', 'admin', 'https://example.com/a', 1), ('b', 'g2', 'Beta', '', '', 't2', NULL, '', 0);
      INSERT INTO events (id, group_id, title, starts_at, created_by, created_at) VALUES ('e', 'g1', 'E', 't', 'admin', 't');
      INSERT INTO event_games VALUES ('e', 'a');
      INSERT INTO servers (id, group_id, game_id, name, address, created_at) VALUES ('s', 'g2', 'b', 'S', '10.0.0.1', 't');`);
    old.close();
  });
  try {
    expect(app.games.groupGames("g1")).toMatchObject([
      { id: "a", name: "Alpha", genre: "RTS", install_notes: "unzip", buy_download_url: "https://example.com/a", needs_network: 1, custom: 0, created_by: "admin", added_by: "admin", groups: 1 },
    ]);
    expect(app.games.groupGames("g2")).toMatchObject([{ id: "b", custom: 0, added_by: null }]);
    expect(app.db.prepare("SELECT * FROM event_games").all()).toEqual([{ event_id: "e", game_id: "a" }]);
    expect(app.db.prepare("SELECT game_id FROM servers").get()).toEqual({ game_id: "b" });
    expect(app.games.gameLibraryFor("g2")).toEqual([]);
    expect(app.db.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(app.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    // Foreign keys still work against the replaced table: deleting a game clears what pointed at it.
    app.games.setCustom("a", true);
    expect(app.games.gameLibraryFor("g2").map((g) => g.id)).toEqual(["a"]);
    app.games.destroyGame("a");
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM event_games").get()).toMatchObject({ n: 0 });
  } finally {
    app.close();
  }
});

it("attaches a group's files to a custom game and brings only the ticked ones along to a second group", async () => {
  const app = await install();
  try {
    app.db.exec(people);
    app.db.exec(`INSERT INTO files (id, name, size, blob, token, created_at) VALUES ('f1', 'game.zip', 4, 'b1', 't1', 't'), ('f2', 'patch.zip', 2, 'b2', 't2', 't'), ('f3', 'other.zip', 1, 'b3', 't3', 't');
      INSERT INTO group_files (group_id, file_id, added_at) VALUES ('g1', 'f1', 't'), ('g1', 'f2', 't'), ('g2', 'f3', 't');`);
    const custom = app.games.addGame({ ...details, groupId: "g1", custom: true }, "admin");

    // Only files the saving group lists can be attached, and only to custom games.
    expect(app.games.usableFiles(custom, "g1", true, ["f1", "f2", "f3", "f1"])).toEqual(["f1", "f2"]);
    expect(app.games.usableFiles(custom, "g1", false, ["f1"])).toEqual([]);
    app.games.setGameFiles(custom, ["f1", "f2"], "admin");
    expect(app.games.groupGames("g1")[0]?.files.map((f) => [f.name, f.token, f.in_group])).toEqual([["game.zip", "t1", 1], ["patch.zip", "t2", 1]]);

    // The second group sees which files belong to the game, without download links, and picks one.
    expect(app.games.gameLibraryFor("g2")[0]?.files.map((f) => [f.name, f.token, f.in_group])).toEqual([["game.zip", null, 0], ["patch.zip", null, 0]]);
    app.games.linkGame("g2", custom, "bo", ["f1", "f3"]);
    expect(app.db.prepare("SELECT file_id FROM group_files WHERE group_id = 'g2' ORDER BY file_id").all()).toEqual([{ file_id: "f1" }, { file_id: "f3" }]);
    expect(app.games.groupGames("g2")[0]?.files.map((f) => [f.name, f.token])).toEqual([["game.zip", "t1"], ["patch.zip", null]]);

    // A file that already belongs to the game stays attached when someone saves from a group that does not list it.
    expect(app.games.usableFiles(custom, "g2", true, ["f2", "f3"])).toEqual(["f2", "f3"]);
    app.games.setGameFiles(custom, ["f2"], "bo");
    expect(app.games.gameFileCount(custom)).toBe(1);

    // Deleting the game keeps the files; a game that stops being custom lets go of its files.
    app.games.unlinkGame("g2", custom);
    app.games.setCustom(custom, false);
    expect(app.games.gameFileCount(custom)).toBe(0);
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM files").get()).toMatchObject({ n: 3 });
  } finally {
    app.close();
  }
});

it("lets someone add only people from their other groups, straight away as members", async () => {
  const app = await install();
  try {
    app.db.exec(people);
    app.db.exec(`INSERT INTO users VALUES ('cy', 'c@example.test', 'Cy', NULL, 0, 't'), ('di', 'd@example.test', 'Di', NULL, 0, 't');
      INSERT INTO groups (id, name, created_by, created_at) VALUES ('g3', 'Three', 'di', 't');
      INSERT INTO memberships VALUES ('g1', 'admin', 'organizer', 't'), ('g2', 'admin', 'organizer', 't'), ('g1', 'bo', 'member', 't'), ('g1', 'cy', 'member', 't'), ('g2', 'cy', 'member', 't'), ('g3', 'di', 'organizer', 't');
      INSERT INTO invitations (id, group_id, email, token, invited_by, created_at, expires_at) VALUES ('i', 'g2', 'b@example.test', 'tok', 'admin', 't', 't');`);
    const groups = await import("@/lib/groups.server");
    // Bo is known from group One and not yet in Two; Cy is already in Two; Di shares no group with the admin.
    expect(groups.knownPeople("admin", "g2")).toEqual([{ id: "bo", name: "Bo", groups: "One" }]);
    expect(() => groups.addKnownPerson("g2", "admin", "di")).toThrow("only add people from your other groups");
    groups.addKnownPerson("g2", "admin", "bo");
    expect(app.db.prepare("SELECT role FROM memberships WHERE group_id = 'g2' AND user_id = 'bo'").get()).toEqual({ role: "member" });
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM invitations").get()).toMatchObject({ n: 0 });
    expect(groups.knownPeople("admin", "g2")).toEqual([]);
  } finally {
    app.close();
  }
});
