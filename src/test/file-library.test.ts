// @vitest-environment node
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

async function install(prepare?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "lpp-library-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  prepare?.(dir);
  vi.resetModules();
  const db = (await import("@/lib/db.server")).getDb();
  return {
    db,
    files: await import("@/lib/files.server"),
    library: await import("@/lib/library.server"),
    groups: await import("@/lib/groups.server"),
    close() {
      db.close();
      if (previous === undefined) delete process.env["DATA_DIR"];
      else process.env["DATA_DIR"] = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
const BLOB = "11111111-1111-1111-1111-111111111111";
const people = `INSERT INTO users VALUES ('admin', 'a@example.test', 'Admin', NULL, 1, 't'), ('bo', 'b@example.test', 'Bo', NULL, 0, 't');
  INSERT INTO groups (id, name, created_by, created_at) VALUES ('g1', 'One', 'admin', 't'), ('g2', 'Two', 'bo', 't');`;

it("stores a file once, lets a second group add it, and deletes it only when the last group removes it", async () => {
  const app = await install();
  try {
    app.db.exec(people);
    writeFileSync(app.files.blobPath(BLOB), "game");
    const id = app.library.addFile({ groupId: "g1", name: "game.zip", note: "v1", size: 4, blob: BLOB }, "admin");

    expect(app.library.libraryFor("g1")).toEqual([]);
    expect(app.library.libraryFor("g2")).toEqual([{ id, name: "game.zip", note: "v1", size: 4 }]);
    app.library.linkFile("g2", id, "bo");
    app.library.linkFile("g2", id, "bo");
    expect(app.library.libraryFor("g2")).toEqual([]);
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM files").get()).toMatchObject({ n: 1 });
    expect(app.library.groupFile("g2", id)).toMatchObject({ created_by: "admin", added_by: "bo" });

    app.db.prepare("INSERT INTO proposals (id, group_id, user_id, area, payload, created_at) VALUES ('p', 'g2', 'bo', 'files', ?, 't')").run(JSON.stringify({ fileId: id }));
    expect(app.library.unlinkFile("g1", id)).toEqual({ deleted: false });
    expect(existsSync(app.files.blobPath(BLOB))).toBe(true);
    expect(app.library.groupFile("g1", id)).toBeUndefined();

    expect(app.library.unlinkFile("g2", id)).toEqual({ deleted: true });
    expect(existsSync(app.files.blobPath(BLOB))).toBe(false);
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM files").get()).toMatchObject({ n: 0 });
    expect(app.db.prepare("SELECT COUNT(*) AS n FROM proposals").get()).toMatchObject({ n: 0 });
    expect(() => app.library.linkFile("g1", id, "admin")).toThrow("no longer in the library");
  } finally {
    app.close();
  }
});

it("keeps every existing file in the group it was uploaded to when files move into the library", async () => {
  const app = await install((dir) => {
    const old = new DatabaseSync(join(dir, "lan-party-planner.db"));
    old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT, is_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
      CREATE TABLE files (
        id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL,
        blob TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, downloads INTEGER NOT NULL DEFAULT 0,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL
      );
      ${people}
      INSERT INTO files VALUES ('f1', 'g1', 'a.zip', 'first', 10, 'blob-a', 'token-a', 3, 'admin', 't1'), ('f2', 'g2', 'b.zip', '', 20, 'blob-b', 'token-b', 0, NULL, 't2');`);
    old.close();
  });
  try {
    expect(app.db.prepare("SELECT id, name, note, size, blob, token, downloads, created_by FROM files ORDER BY id").all()).toEqual([
      { id: "f1", name: "a.zip", note: "first", size: 10, blob: "blob-a", token: "token-a", downloads: 3, created_by: "admin" },
      { id: "f2", name: "b.zip", note: "", size: 20, blob: "blob-b", token: "token-b", downloads: 0, created_by: null },
    ]);
    expect(app.db.prepare("SELECT group_id, file_id, added_by FROM group_files ORDER BY file_id").all()).toEqual([
      { group_id: "g1", file_id: "f1", added_by: "admin" },
      { group_id: "g2", file_id: "f2", added_by: null },
    ]);
    expect(app.library.libraryFor("g1").map((f) => f.id)).toEqual(["f2"]);
    expect(app.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    app.close();
  }
});

it("lets the installation admin see every group and join one as organizer", async () => {
  const app = await install();
  try {
    app.db.exec(`${people} INSERT INTO memberships VALUES ('g1', 'admin', 'member', 't'), ('g2', 'bo', 'organizer', 't');`);
    expect(app.groups.allGroups("admin").map((g) => [g.name, g.creator, g.members, g.role])).toEqual([
      ["One", "Admin", 1, "member"], ["Two", "Bo", 1, null],
    ]);
    app.groups.joinAsOrganizer("g2", "admin");
    app.groups.joinAsOrganizer("g1", "admin");
    expect(app.groups.allGroups("admin").map((g) => [g.members, g.role])).toEqual([[1, "organizer"], [2, "organizer"]]);
    expect(() => app.groups.joinAsOrganizer("nope", "admin")).toThrow("Group not found.");
  } finally {
    app.close();
  }
});
