// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

it("adds servers and network access to an existing installation without touching its games", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-server-migration-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  const fixture = new DatabaseSync(join(dir, "lan-party-planner.db"));
  fixture.exec("CREATE TABLE games (id TEXT PRIMARY KEY, name TEXT); INSERT INTO games VALUES ('old', 'Existing game');");
  fixture.close();
  try {
    vi.resetModules();
    const db = (await import("@/lib/db.server")).getDb();
    expect(db.prepare("SELECT * FROM games").get()).toMatchObject({ id: "old", name: "Existing game", needs_network: 0 });
    db.exec(`INSERT INTO users (id, email, name, created_at) VALUES ('u', 'u@example.test', 'U', 't');
      INSERT INTO groups (id, name, created_by, created_at) VALUES ('g', 'G', 'u', 't');
      INSERT INTO servers (id, group_id, game_id, name, address, created_at) VALUES ('s', 'g', 'old', 'S', '10.0.0.1', 't');
      INSERT INTO networks (group_id, name) VALUES ('g', 'Mesh');
      INSERT INTO network_requests (id, group_id, user_id, created_at) VALUES ('r', 'g', 'u', 't');`);
    expect(db.prepare("SELECT status, reach FROM servers").get()).toMatchObject({ status: "online", reach: "internet" });
    expect(db.prepare("SELECT status FROM network_requests").get()).toMatchObject({ status: "pending" });
    // One request per member per group.
    expect(() => db.exec("INSERT INTO network_requests (id, group_id, user_id, created_at) VALUES ('r2', 'g', 'u', 't')")).toThrow();
    // Removing a game keeps its server.
    db.exec("DELETE FROM games WHERE id = 'old'");
    expect(db.prepare("SELECT game_id FROM servers").get()).toMatchObject({ game_id: null });
    db.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
