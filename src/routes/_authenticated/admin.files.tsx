import { AdminError, AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { When } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { deleteLibraryFile } from "@/lib/admin.functions";
import { formatBytes } from "@/lib/file-fields";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin/files")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Files", "Manage shared files across all groups on this installation."),
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
  component: AdminPage,
});

function AdminPage() {
  const { data } = useSuspenseQuery(adminQuery);
  const callDeleteFile = useServerFn(deleteLibraryFile);
  const deleteFile = useAction((id: string) => callDeleteFile({ data: { id } }), { success: "File deleted." });
  const stored = data.files.reduce((sum, f) => sum + f.size, 0);

  return (
    <section className="min-w-0">
      <h2 className="text-2xl font-semibold">Files</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every shared file is stored once and listed in the groups that added it. A file is deleted when its last group
        removes it, or when you delete it here.
        {data.files.length > 0 ? ` ${data.files.length} ${data.files.length === 1 ? "file" : "files"}, ${formatBytes(stored)} in total.` : ""}
      </p>
      {data.files.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No files have been shared yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card" aria-label="File library">
          {data.files.map((f) => (
            <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium" title={f.name}>{f.name}</p>
                <p className="truncate text-muted-foreground">
                  {formatBytes(f.size)} · {f.by ? `${f.by} · ` : ""}<When iso={f.created_at} dateOnly /> · {f.downloads} {f.downloads === 1 ? "download" : "downloads"}
                </p>
                <p className="truncate text-muted-foreground">{f.groups ? `In: ${f.groups}` : "In no group"}{f.games ? ` · For: ${f.games}` : ""}</p>
              </div>
              <Button
                variant="ghost" size="icon" aria-label={`Delete ${f.name}`} disabled={deleteFile.isPending}
                onClick={() => {
                  if (window.confirm(`Delete ${f.name} for every group? Its download link stops working.`)) deleteFile.mutate(f.id);
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

    </section>
  );
}
