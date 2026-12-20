// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

it("keeps a panel's servers in step without losing what an organizer added or touching hand-made servers", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-panel-sync-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  // An installation from before panels existed, with one server added by hand.
  const fixture = new DatabaseSync(join(dir, "lan-party-planner.db"));
  fixture.exec(`CREATE TABLE servers (id TEXT PRIMARY KEY, group_id TEXT NOT NULL, game_id TEXT, name TEXT NOT NULL, address TEXT NOT NULL,
      join_password TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'online', reach TEXT NOT NULL DEFAULT 'internet',
      notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
    INSERT INTO servers (id, group_id, name, address, created_at) VALUES ('manual', 'g', 'By hand', '10.0.0.9:7777', 't');`);
  fixture.close();
  try {
    vi.resetModules();
    const db = (await import("@/lib/db.server")).getDb();
    const { applyInstances } = await import("@/lib/panels/sync.server");
    db.exec(`INSERT INTO users (id, email, name, created_at) VALUES ('u', 'u@example.test', 'U', 't');
      INSERT INTO groups (id, name, created_by, created_at) VALUES ('g', 'G', 'u', 't');
      INSERT INTO server_hosts (id, group_id, name, address, panel, panel_url, created_at) VALUES ('h', 'g', 'Box', 'play.example.test', 'amp', 'http://panel.test', 't');`);
    const host = { id: "h", group_id: "g", address: "play.example.test", reach: "network" };
    const names = () => (db.prepare("SELECT name FROM servers ORDER BY name").all() as { name: string }[]).map((r) => r.name);

    applyInstances(host, [
      { externalId: "a", name: "Alpha", port: 27015, status: "online", players: "2/8" },
      { externalId: "b", name: "Bravo", port: null, status: "offline", players: "" },
    ]);
    expect(names()).toEqual(["Alpha", "Bravo", "By hand"]);
    expect(db.prepare("SELECT address, status, players, reach, hidden FROM servers WHERE external_id = 'a'").get())
      .toMatchObject({ address: "play.example.test:27015", status: "online", players: "2/8", reach: "network", hidden: 0 });

    db.exec("UPDATE servers SET join_password = 'secret', notes = 'Bring mods', hidden = 1 WHERE external_id = 'a'");
    applyInstances(host, [{ externalId: "a", name: "Alpha renamed", port: 27016, status: "maintenance", players: "" }]);
    expect(names()).toEqual(["Alpha renamed", "By hand"]);
    expect(db.prepare("SELECT address, status, join_password, notes, hidden FROM servers WHERE external_id = 'a'").get())
      .toMatchObject({ address: "play.example.test:27016", status: "maintenance", join_password: "secret", notes: "Bring mods", hidden: 1 });
    expect(db.prepare("SELECT last_sync_at IS NOT NULL AS read, last_error FROM server_hosts").get()).toMatchObject({ read: 1, last_error: "" });

    // Removing the connection takes its servers along, and nothing else.
    db.exec("DELETE FROM server_hosts WHERE id = 'h'");
    expect(names()).toEqual(["By hand"]);
    db.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
