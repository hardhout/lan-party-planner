import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all, one, run } from "./db.server";
import { requireMember } from "./auth.server";
import { applyFileNote, contributor, fileNoteInput, fileOwner, permissionsOf, propose, REFUSED } from "./contrib.server";
import { maxUploadBytes, removeBlob } from "./files.server";
import { canRemove } from "./permissions";

const id = z.string().min(1).max(64);

export type SharedFile = {
  id: string; name: string; note: string; size: number; token: string; downloads: number;
  created_by: string | null; created_at: string; by: string | null;
};

/** Every member sees the group's files and their download links. */
export const listFiles = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    requireMember(data.groupId);
    const items = all<SharedFile>(
      `SELECT f.id, f.name, f.note, f.size, f.token, f.downloads, f.created_by, f.created_at, u.name AS by
       FROM files f LEFT JOIN users u ON u.id = f.created_by WHERE f.group_id = ? ORDER BY f.name COLLATE NOCASE`,
      data.groupId,
    );
    return { items, maxBytes: maxUploadBytes() };
  });

/** Changes a file's description only; the name and the file itself stay as uploaded. Members may do this for their own files. */
export const saveFileNote = createServerFn({ method: "POST" })
  .inputValidator((d) => fileNoteInput.parse(d))
  .handler(async ({ data }): Promise<{ pending: boolean }> => {
    const file = one<{ name: string; created_by: string | null }>(
      "SELECT name, created_by FROM files WHERE id = ? AND group_id = ?", data.id, data.groupId,
    );
    const { user, outcome } = contributor(data.groupId, "files", file ? file.created_by : fileOwner(data.groupId, data.id));
    if (!file) throw new Error("That file no longer exists.");
    if (outcome === "propose") {
      await propose(data.groupId, user, "files", data.id, { note: data.note }, file.name);
      return { pending: true };
    }
    applyFileNote(data);
    return { pending: false };
  });

export const deleteFile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    const { user, role } = requireMember(data.groupId);
    const file = one<{ blob: string; created_by: string | null }>(
      "SELECT blob, created_by FROM files WHERE id = ? AND group_id = ?", data.id, data.groupId,
    );
    if (!file) return { ok: true };
    if (!canRemove(role, permissionsOf(data.groupId).files, user.id, file.created_by)) throw new Error(REFUSED);
    run("DELETE FROM files WHERE id = ? AND group_id = ?", data.id, data.groupId);
    run("DELETE FROM proposals WHERE group_id = ? AND area = 'files' AND target_id = ?", data.groupId, data.id);
    removeBlob(file.blob);
    return { ok: true };
  });
