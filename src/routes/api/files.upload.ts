import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { applyFile, contributor, propose } from "@/lib/contrib.server";
import { cleanFileName, formatBytes } from "@/lib/file-fields";
import { maxUploadBytes, receiveUpload, removeBlob, TooLarge } from "@/lib/files.server";

const input = z.object({
  groupId: z.string().min(1).max(64),
  name: z.string().max(1000).transform(cleanFileName).pipe(z.string().min(1)),
  note: z.string().trim().max(500),
});
const reply = (status: number, body: { pending: boolean } | { error: string }) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// The file itself is the request body, so it goes straight to disk however large it is.
export const Route = createFileRoute("/api/files/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Browsers only send this header from the app's own pages, so other sites cannot upload on someone's behalf.
        if (request.headers.get("x-lpp-upload") !== "1") return reply(400, { error: "Upload from the Files page." });
        const q = new URL(request.url).searchParams;
        const parsed = input.safeParse({ groupId: q.get("groupId"), name: q.get("name") ?? "", note: q.get("note") ?? "" });
        if (!parsed.success) return reply(400, { error: "That file has no usable name." });
        const { groupId, name, note } = parsed.data;

        let who: ReturnType<typeof contributor>;
        try {
          who = contributor(groupId, "files");
        } catch (e) {
          return reply(403, { error: e instanceof Error ? e.message : "You can't upload here." });
        }
        const limit = maxUploadBytes();
        const tooLarge = `This file is larger than the ${formatBytes(limit)} this installation accepts.`;
        if (Number(request.headers.get("content-length") ?? 0) > limit) return reply(413, { error: tooLarge });
        if (!request.body) return reply(400, { error: "Choose a file first." });

        let stored: { blob: string; size: number };
        try {
          stored = await receiveUpload(request.body, limit);
        } catch (e) {
          if (e instanceof TooLarge) return reply(413, { error: tooLarge });
          console.warn("Upload failed:", e instanceof Error ? e.message : e);
          return reply(400, { error: "The upload did not complete. Try again." });
        }
        const data = { groupId, name, note, size: stored.size, blob: stored.blob };
        try {
          if (who.outcome === "propose") {
            await propose(groupId, who.user, "files", null, data, name);
            return reply(200, { pending: true });
          }
          applyFile(data, who.user.id);
          return reply(200, { pending: false });
        } catch (e) {
          removeBlob(stored.blob);
          return reply(400, { error: e instanceof Error ? e.message : "The file could not be saved." });
        }
      },
    },
  },
});
