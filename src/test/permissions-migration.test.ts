// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

it("keeps existing groups organizers-only and existing games untouched when member settings arrive", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-permissions-migration-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  const fixture = new DatabaseSync(join(dir, "lan-party-planner.db"));
  fixture.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT, is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
    CREATE TABLE games (id TEXT PRIMARY KEY, group_id TEXT, name TEXT);
    INSERT INTO users VALUES ('u', 'u@example.test', 'U', NULL, 1, 't');
    INSERT INTO groups VALUES ('g', 'Old group', '', 'u', 't');
    INSERT INTO games VALUES ('old', 'g', 'Existing game');`);
  fixture.close();
  try {
    vi.resetModules();
    const db = (await import("@/lib/db.server")).getDb();
    expect(db.prepare("SELECT member_polls, member_games, member_servers, member_invites FROM groups").get())
      .toMatchObject({ member_polls: "off", member_games: "off", member_servers: "off", member_invites: "off" });
    expect(db.prepare("SELECT member_files FROM groups").get()).toMatchObject({ member_files: "off" });
    db.exec("INSERT INTO files (id, group_id, name, size, blob, token, created_at) VALUES ('f', 'g', 'a.zip', 1, 'b', 't', 't')");
    expect(db.prepare("SELECT downloads, note FROM files").get()).toMatchObject({ downloads: 0, note: "" });
    expect(db.prepare("SELECT name, created_by FROM games").get()).toMatchObject({ name: "Existing game", created_by: null });
    db.exec("INSERT INTO proposals (id, group_id, user_id, area, payload, created_at) VALUES ('p', 'g', 'u', 'games', '{}', 't')");
    expect(db.prepare("SELECT status FROM proposals").get()).toMatchObject({ status: "pending" });
    db.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
