// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

it("preserves existing games and persists buy/download links across reopening", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-game-migration-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  const fixture = new DatabaseSync(join(dir, "lan-party-planner.db"));
  fixture.exec("CREATE TABLE games (id TEXT PRIMARY KEY, name TEXT); INSERT INTO games VALUES ('old', 'Existing game');");
  fixture.close();
  try {
    vi.resetModules();
    const db = (await import("@/lib/db.server")).getDb();
    expect(db.prepare("SELECT * FROM games").get()).toMatchObject({ id: "old", name: "Existing game", buy_download_url: "" });
    db.prepare("UPDATE games SET buy_download_url = ? WHERE id = 'old'").run("https://example.com/game");
    db.close();
    vi.resetModules();
    const reopened = (await import("@/lib/db.server")).getDb();
    expect(reopened.prepare("SELECT * FROM games").get()).toMatchObject({ id: "old", name: "Existing game", buy_download_url: "https://example.com/game" });
    reopened.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});