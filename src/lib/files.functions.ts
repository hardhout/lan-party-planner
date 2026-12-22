import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { all } from "./db.server";
import { requireMember } from "./auth.server";
import { applyFileLink, applyFileNote, contributor, fileLinkInput, fileNoteInput, permissionsOf, propose, REFUSED } from "./contrib.server";
import { maxUploadBytes } from "./files.server";
import { groupFile, libraryFor, unlinkFile } from "./library.server";
import { canRemove } from "./permissions";

const id = z.string().min(1).max(64);

export type SharedFile = {
  id: string; name: string; note: string; size: number; token: string; downloads: number;
  /** Who uploaded it (may change its description) and who added it to this group (may take it off again). */
  created_by: string | null; added_by: string | null; added_at: string; by: string | null;
  /** How many groups list this file. */
  groups: number;
};

/** Every member sees the files their group lists and their download links. */
export const listFiles = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    requireMember(data.groupId);
    const items = all<SharedFile>(
      `SELECT f.id, f.name, f.note, f.size, f.token, f.downloads, f.created_by, gf.added_by, gf.added_at, u.name AS by,
         (SELECT COUNT(*) FROM group_files x WHERE x.file_id = f.id) AS groups
       FROM group_files gf JOIN files f ON f.id = gf.file_id LEFT JOIN users u ON u.id = gf.added_by
       WHERE gf.group_id = ? ORDER BY f.name COLLATE NOCASE`,
      data.groupId,
    );
    return { items, maxBytes: maxUploadBytes() };
  });

/** Files other groups on this installation already shared, for whoever may add files to this group. */
export const listLibrary = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data }) => {
    contributor(data.groupId, "files");
    return libraryFor(data.groupId);
  });

/** Lists a library file in this group too, without storing it a second time. */
export const addFromLibrary = createServerFn({ method: "POST" })
  .inputValidator((d) => fileLinkInput.parse(d))
  .handler(async ({ data }): Promise<{ pending: boolean }> => {
    const { user, outcome } = contributor(data.groupId, "files");
    const file = libraryFor(data.groupId).find((f) => f.id === data.fileId);
    if (!file) throw new Error("That file is no longer in the library, or this group already has it.");
    if (outcome === "propose") {
      await propose(data.groupId, user, "files", null, { fileId: data.fileId }, file.name);
      return { pending: true };
    }
    applyFileLink(data, user.id);
    return { pending: false };
  });

/** Changes a file's description only; the name and the file itself stay as uploaded. Members may do this for files they uploaded. */
export const saveFileNote = createServerFn({ method: "POST" })
  .inputValidator((d) => fileNoteInput.parse(d))
  .handler(async ({ data }): Promise<{ pending: boolean }> => {
    const file = groupFile(data.groupId, data.id);
    const { user, outcome } = contributor(data.groupId, "files", file?.created_by ?? null);
    if (!file) throw new Error("That file no longer exists.");
    if (outcome === "propose") {
      await propose(data.groupId, user, "files", data.id, { note: data.note }, file.name);
      return { pending: true };
    }
    applyFileNote(data);
    return { pending: false };
  });

/** Takes a file off this group's list. It is deleted for good once no group lists it any more. */
export const removeFile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }): Promise<{ deleted: boolean }> => {
    const { user, role } = requireMember(data.groupId);
    const file = groupFile(data.groupId, data.id);
    if (!file) return { deleted: false };
    if (!canRemove(role, permissionsOf(data.groupId).files, user.id, file.added_by)) throw new Error(REFUSED);
    return unlinkFile(data.groupId, data.id);
  });
