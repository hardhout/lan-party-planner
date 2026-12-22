// The installation's file library. Every shared file is stored once, in `files`; `group_files` says
// which groups list it, so a second group adds the same file instead of uploading it again.
import { randomBytes } from "node:crypto";
import { all, now, one, run, uid } from "./db.server";
import { blobExists, removeBlob } from "./files.server";

export type NewFile = { groupId: string; name: string; note: string; size: number; blob: string };

/** Puts an uploaded file in the library and lists it in the group it was uploaded for. */
export function addFile(data: NewFile, userId: string): string {
  if (!blobExists(data.blob)) throw new Error("That file is no longer stored here. Ask for it to be uploaded again.");
  const fid = uid();
  run(
    "INSERT INTO files (id, name, note, size, blob, token, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    fid, data.name, data.note, data.size, data.blob, randomBytes(32).toString("base64url"), userId, now(),
  );
  run("INSERT INTO group_files (group_id, file_id, added_by, added_at) VALUES (?, ?, ?, ?)", data.groupId, fid, userId, now());
  return fid;
}

/** Lists a file that is already in the library in one more group. Nothing is copied. */
export function linkFile(groupId: string, fileId: string, userId: string): string {
  if (!one("SELECT 1 FROM files WHERE id = ?", fileId)) throw new Error("That file is no longer in the library.");
  run("INSERT OR IGNORE INTO group_files (group_id, file_id, added_by, added_at) VALUES (?, ?, ?, ?)", groupId, fileId, userId, now());
  return fileId;
}

/** A file as one group lists it: who uploaded it and who added it to this group. */
export function groupFile(groupId: string, fileId: string): { name: string; created_by: string | null; added_by: string | null } | undefined {
  return one(
    `SELECT f.name, f.created_by, gf.added_by FROM group_files gf JOIN files f ON f.id = gf.file_id
     WHERE gf.group_id = ? AND gf.file_id = ?`,
    groupId, fileId,
  );
}

/** The description belongs to the file, so every group that lists it shows the same one. */
export function setFileNote(groupId: string, fileId: string, note: string): string {
  if (!groupFile(groupId, fileId)) throw new Error("That file no longer exists.");
  run("UPDATE files SET note = ? WHERE id = ?", note, fileId);
  return fileId;
}

/** Deletes a file for every group: its row, what still waits for approval about it, and the stored file. */
export function destroyFile(fileId: string): void {
  const file = one<{ blob: string }>("SELECT blob FROM files WHERE id = ?", fileId);
  if (!file) return;
  run(
    `DELETE FROM proposals WHERE area = 'files'
     AND (target_id = ? OR CASE WHEN json_valid(payload) THEN json_extract(payload, '$.fileId') END = ?)`,
    fileId, fileId,
  );
  run("DELETE FROM files WHERE id = ?", fileId);
  removeBlob(file.blob);
}

/** Takes a file off one group's list. Once no group lists it any more, the file itself is deleted. */
export function unlinkFile(groupId: string, fileId: string): { deleted: boolean } {
  run("DELETE FROM group_files WHERE group_id = ? AND file_id = ?", groupId, fileId);
  run("DELETE FROM proposals WHERE group_id = ? AND area = 'files' AND target_id = ?", groupId, fileId);
  const left = one<{ n: number }>("SELECT COUNT(*) AS n FROM group_files WHERE file_id = ?", fileId)?.n ?? 0;
  if (left > 0) return { deleted: false };
  destroyFile(fileId);
  return { deleted: true };
}

export type LibraryFile = { id: string; name: string; note: string; size: number };

/** Library files a group does not list yet. No names of people: they may belong to other groups. */
export function libraryFor(groupId: string): LibraryFile[] {
  return all<LibraryFile>(
    `SELECT f.id, f.name, f.note, f.size FROM files f
     WHERE NOT EXISTS (SELECT 1 FROM group_files gf WHERE gf.file_id = f.id AND gf.group_id = ?)
     ORDER BY f.name COLLATE NOCASE`,
    groupId,
  );
}
