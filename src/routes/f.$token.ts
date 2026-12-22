import { createFileRoute } from "@tanstack/react-router";
import { one, run } from "@/lib/db.server";
import { attachment, byteRange } from "@/lib/file-fields";
import { blobSize, readBlob } from "@/lib/files.server";

const gone = () => new Response("This file is no longer shared.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// Download link for a shared file. Anyone who has the link can download; the long random
// token is the only key, and it gives access to this one file and nothing else.
export const Route = createFileRoute("/f/$token")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[A-Za-z0-9_-]{20,64}$/.test(params.token)) return gone();
        const file = one<{ id: string; name: string; blob: string }>("SELECT id, name, blob FROM files WHERE token = ?", params.token);
        const size = file ? blobSize(file.blob) : null;
        if (!file || size === null) return gone();
        const range = byteRange(request.headers.get("range"), size);
        if (range === "invalid") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
        const start = range?.start ?? 0;
        const end = range?.end ?? size - 1;
        if (start === 0) run("UPDATE files SET downloads = downloads + 1 WHERE id = ?", file.id);
        return new Response(readBlob(file.blob, start, end), {
          status: range ? 206 : 200,
          headers: {
            // Always saved as a download, never shown as a page, whatever was uploaded.
            "Content-Type": "application/octet-stream",
            "Content-Disposition": attachment(file.name),
            "Content-Length": String(end - start + 1),
            "Accept-Ranges": "bytes",
            ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
            "X-Content-Type-Options": "nosniff",
            "X-Robots-Tag": "noindex",
            "Cache-Control": "private, no-store",
          },
        });
      },
    },
  },
});
