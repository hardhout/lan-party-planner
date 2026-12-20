// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";

it("upgrades existing events without losing their data and can open again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-event-migration-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  const fixture = new DatabaseSync(join(dir, "lan-party-planner.db"));
  fixture.exec("CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT); INSERT INTO events VALUES ('old', 'Existing LAN');");
  fixture.close();
  try {
    vi.resetModules();
    const { getDb } = await import("@/lib/db.server");
    const db = getDb();
    expect(db.prepare("SELECT * FROM events").get()).toMatchObject({
      id: "old", title: "Existing LAN", invitation_image: "", voice_url: "", messenger_url: "",
    });
    db.close();
    vi.resetModules();
    const reopened = (await import("@/lib/db.server")).getDb();
    expect(reopened.prepare("SELECT COUNT(*) AS count FROM events").get()).toMatchObject({ count: 1 });
    reopened.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});