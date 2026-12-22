// Shared files: names, sizes and download ranges. Pure and covered by tests.
import { z } from "zod";

/** Largest single file an installation accepts unless MAX_UPLOAD_GB says otherwise. */
export const DEFAULT_MAX_UPLOAD_GB = 20;
const GB = 1024 ** 3;

/** The per-file limit in bytes, from the MAX_UPLOAD_GB setting when it is a sensible number. */
export function uploadLimitBytes(setting: string | undefined): number {
  const gb = Number(setting);
  return Math.floor((setting?.trim() && Number.isFinite(gb) && gb > 0 ? gb : DEFAULT_MAX_UPLOAD_GB) * GB);
}

/** The name a file is listed and downloaded under: no folders, no control characters. Empty when nothing usable is left. */
export function cleanFileName(raw: string): string {
  const last = raw.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const name = last.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200).trim();
  return /^\.*$/.test(name) ? "" : name;
}

/** A shared file's name and description, checked the same way at upload and again when an upload is approved. */
export const fileName = z.string().max(1000).transform(cleanFileName).pipe(z.string().min(1));
export const fileNote = z.string().trim().max(500);

export function formatBytes(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit] ?? "bytes"}`;
}

/** Content-Disposition that always saves the file instead of opening it in the browser. */
export function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/**
 * The part of a file a download asks for, so an interrupted download can continue.
 * null: send the whole file. "invalid": the range lies outside the file.
 */
export function byteRange(header: string | null, size: number): { start: number; end: number } | "invalid" | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m) return null;
  const [from, to] = [m[1] ?? "", m[2] ?? ""];
  if (!from && !to) return null;
  if (!from) {
    const tail = Number(to);
    return tail === 0 ? "invalid" : { start: Math.max(0, size - tail), end: size - 1 };
  }
  const start = Number(from);
  const end = to ? Math.min(Number(to), size - 1) : size - 1;
  return start >= size || start > end ? "invalid" : { start, end };
}
