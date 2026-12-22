// Shared files are kept as plain files under DATA_DIR/files, named by a random id; the database
// holds their real name. Nothing is read into memory: uploads and downloads are streamed.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { all, dataDir, uid } from "./db.server";
import { uploadLimitBytes } from "./file-fields";

const BLOB = /^[0-9a-f-]{36}$/;
export const isBlob = (value: unknown): value is string => typeof value === "string" && BLOB.test(value);

export function filesDir(): string {
  const dir = join(dataDir(), "files");
  mkdirSync(dir, { recursive: true });
  return dir;
}
export const blobPath = (blob: string): string => {
  if (!isBlob(blob)) throw new Error("File not found.");
  return join(filesDir(), blob);
};
export const blobExists = (blob: string): boolean => isBlob(blob) && existsSync(blobPath(blob));
export const maxUploadBytes = (): number => uploadLimitBytes(process.env["MAX_UPLOAD_GB"]);

export class TooLarge extends Error {}

/** Streams an upload to disk and stops as soon as it grows past the limit. */
export async function receiveUpload(body: ReadableStream<Uint8Array>, limit: number): Promise<{ blob: string; size: number }> {
  const blob = uid();
  const part = `${blobPath(blob)}.part`;
  let size = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      done(size > limit ? new TooLarge() : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]), counter, createWriteStream(part));
    if (size === 0) throw new Error("empty upload");
    renameSync(part, blobPath(blob));
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
  return { blob, size };
}

export function removeBlob(blob: string | null | undefined): void {
  if (isBlob(blob)) rmSync(blobPath(blob), { force: true });
}

/** Size on disk, or null when the file is gone. */
export function blobSize(blob: string): number | null {
  try {
    return statSync(blobPath(blob)).size;
  } catch {
    return null;
  }
}

export function readBlob(blob: string, start: number, end: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(blobPath(blob), { start, end })) as unknown as ReadableStream<Uint8Array>;
}

/** The stored file a waiting suggestion refers to, if it is a file upload. */
export function proposalBlob(p: { area: string; payload: string }): string | null {
  if (p.area !== "files") return null;
  try {
    const raw: unknown = JSON.parse(p.payload);
    const blob = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)["blob"] : null;
    return isBlob(blob) ? blob : null;
  } catch {
    return null;
  }
}

/** Removes stored files nothing refers to any more (left by a deleted account, group or broken upload). */
export function sweepFiles(olderThanMs = 24 * 3600_000): number {
  const kept = new Set(all<{ blob: string }>("SELECT blob FROM files").map((f) => f.blob));
  for (const p of all<{ area: string; payload: string }>("SELECT area, payload FROM proposals WHERE area = 'files' AND status = 'pending'")) {
    const blob = proposalBlob(p);
    if (blob) kept.add(blob);
  }
  let removed = 0;
  const dir = filesDir();
  for (const entry of readdirSync(dir)) {
    if (kept.has(entry)) continue;
    const path = join(dir, entry);
    try {
      if (Date.now() - statSync(path).mtimeMs < olderThanMs) continue;
      rmSync(path, { force: true });
      removed += 1;
    } catch {
      // Still being written or already gone.
    }
  }
  return removed;
}
