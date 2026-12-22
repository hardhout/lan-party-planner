// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
      c.close();
    },
  });

it("stores uploads on disk, refuses ones over the limit and clears files nothing refers to", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lpp-files-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  try {
    vi.resetModules();
    const files = await import("@/lib/files.server");
    const { getDb } = await import("@/lib/db.server");

    const kept = await files.receiveUpload(stream(["hello ", "world"]), 100);
    expect(kept.size).toBe(11);
    expect(readFileSync(files.blobPath(kept.blob), "utf8")).toBe("hello world");

    await expect(files.receiveUpload(stream(["12345", "67890"]), 8)).rejects.toBeInstanceOf(files.TooLarge);
    await expect(files.receiveUpload(stream([]), 8)).rejects.toThrow();
    expect(readdirSync(files.filesDir())).toEqual([kept.blob]);

    const db = getDb();
    db.exec(`INSERT INTO users VALUES ('u', 'u@example.test', 'U', NULL, 1, 't');
      INSERT INTO groups (id, name, created_by, created_at) VALUES ('g', 'G', 'u', 't');`);
    db.prepare("INSERT INTO files (id, group_id, name, size, blob, token, created_at) VALUES ('f', 'g', 'a.zip', 11, ?, 'tok', 't')").run(kept.blob);
    const waiting = await files.receiveUpload(stream(["waiting"]), 100);
    db.prepare("INSERT INTO proposals (id, group_id, user_id, area, payload, created_at) VALUES ('p', 'g', 'u', 'files', ?, 't')").run(JSON.stringify({ blob: waiting.blob }));
    const orphan = await files.receiveUpload(stream(["orphan"]), 100);
    const fresh = await files.receiveUpload(stream(["fresh"]), 100);
    const old = new Date(Date.now() - 48 * 3600_000);
    for (const blob of [kept.blob, waiting.blob, orphan.blob]) utimesSync(files.blobPath(blob), old, old);
    writeFileSync(join(files.filesDir(), "broken.part"), "x");
    utimesSync(join(files.filesDir(), "broken.part"), old, old);

    expect(files.sweepFiles()).toBe(2);
    expect(existsSync(files.blobPath(kept.blob))).toBe(true);
    expect(existsSync(files.blobPath(waiting.blob))).toBe(true);
    expect(existsSync(files.blobPath(fresh.blob))).toBe(true);
    expect(existsSync(files.blobPath(orphan.blob))).toBe(false);
    db.close();
  } finally {
    if (previous === undefined) delete process.env["DATA_DIR"];
    else process.env["DATA_DIR"] = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
