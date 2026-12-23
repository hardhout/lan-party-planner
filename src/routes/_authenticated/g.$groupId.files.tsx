import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Link2, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FileUploader } from "@/components/app/file-upload";
import { Empty, Field, When } from "@/components/app/bits";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { formatBytes } from "@/lib/file-fields";
import { addFromLibrary, removeFile, saveFileNote, type SharedFile } from "@/lib/files.functions";
import type { LibraryFile } from "@/lib/library.server";
import { pageHead } from "@/lib/head";
import { canRemove, contribution } from "@/lib/permissions";
import { filesQuery, groupQuery, libraryQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/files")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(filesQuery(params.groupId)),
  head: () => pageHead("Files", "Files your group shares for LAN parties, such as game installers and patches."),
  errorComponent: () => <Empty title="Files could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Files,
});

function Files() {
  const { groupId } = Route.useParams();
  const { data } = useSuspenseQuery(filesQuery(groupId));
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const { user } = Route.useRouteContext();
  const mode = group.permissions.files;
  const outcome = contribution(group.role, mode, user.id);
  // What other groups on this installation already shared, so nobody uploads the same file twice.
  const library = useQuery({ ...libraryQuery(groupId), enabled: outcome !== "refuse" }).data ?? [];
  const callRemove = useServerFn(removeFile);
  const remove = useAction((id: string) => callRemove({ data: { groupId, id } }), {
    success: (r) => (r.deleted ? "File removed and deleted." : "File removed from this group."),
  });

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/f/${token}`);
      toast.success("Download link copied. Anyone who has it can download the file.");
    } catch {
      toast.error("Copying is blocked here. Right-click Download and copy the link instead.");
    }
  };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Files</h2>
        {outcome !== "refuse" ? (
          <AddFileDialog groupId={groupId} maxBytes={data.maxBytes} needsApproval={outcome === "propose"} library={library} listed={data.items} />
        ) : null}
      </div>
      <div role="note" className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg border border-warn/60 bg-warn/10 p-4">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden />
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-warn">No private or sensitive files, and no malware</p>
          <p className="mt-1">
            Anyone who has a file's download link can download it without signing in, and links can be passed on.
            Files are stored as they are, without encryption. Share only things like game installers, patches, maps
            and mods. Never upload documents, photos, passwords, licence keys or anything personal or confidential.
          </p>
          <p className="mt-2">
            Never upload anything that carries a virus, trojan, keylogger or other malware, and check a file before
            you share it. Files here are not scanned: download only what you trust, and scan it yourself before you
            open it.
          </p>
        </div>
      </div>

      <div className="mt-6">
        <Proposals groupId={groupId} area="files" />
        {data.items.length === 0 ? (
          <Empty title="No files yet">
            {outcome !== "refuse" ? "Add game installers, patches or maps so everyone has them before the party." : "Nothing has been shared yet."}
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {data.items.map((f) => (
              <li key={f.id} className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold" title={f.name}>{f.name}</h3>
                  <p className="label-mono mt-1">
                    {formatBytes(f.size)} · {f.by ? `${f.by} · ` : ""}<When iso={f.added_at} dateOnly /> · {f.downloads} {f.downloads === 1 ? "download" : "downloads"}
                    {f.groups > 1 ? ` · shared with ${f.groups - 1} other ${f.groups === 2 ? "group" : "groups"}` : ""}
                  </p>
                  {f.games.length > 0 ? (
                    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                      <span className="text-muted-foreground">For</span>
                      {f.games.map((g) => (
                        <Link key={g.id} to="/g/$groupId/games" params={{ groupId }} hash={`game-${g.id}`} className="rounded-full border border-primary/50 px-2 py-0.5 text-xs text-primary hover:border-primary">
                          {g.name}
                        </Link>
                      ))}
                    </p>
                  ) : null}
                  {f.note ? <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{f.note}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild size="sm">
                    <a href={`/f/${f.token}`} download={f.name}><Download className="h-4 w-4" aria-hidden /> Download<span className="sr-only"> {f.name}</span></a>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void copy(f.token)}>
                    <Link2 className="h-4 w-4" aria-hidden /> Copy link<span className="sr-only"> to {f.name}</span>
                  </Button>
                  {contribution(group.role, mode, user.id, f.created_by) !== "refuse" ? (
                    <NoteDialog
                      groupId={groupId} file={f}
                      trigger={<Button variant="ghost" size="icon" aria-label={`Edit description of ${f.name}`}><Pencil className="h-4 w-4" /></Button>}
                    />
                  ) : null}
                  {canRemove(group.role, mode, user.id, f.added_by) ? (
                    <Button
                      variant="ghost" size="icon" aria-label={`Remove ${f.name}`}
                      onClick={() => {
                        const ask = f.groups > 1
                          ? `Remove ${f.name} from this group? Other groups keep it, and its download link keeps working.`
                          : `Remove ${f.name}? No other group uses it, so it is deleted and its download link stops working.`;
                        if (window.confirm(ask)) remove.mutate(f.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function NoteDialog({ groupId, file, trigger }: { groupId: string; file: SharedFile; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(file.note);
  const callSave = useServerFn(saveFileNote);
  const save = useAction((value: string) => callSave({ data: { groupId, id: file.id, note: value } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : "Description saved."),
    onDone: () => setOpen(false),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setNote(file.note);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit description</DialogTitle>
          <DialogDescription className="break-words">{file.name}. The file and its name stay as they are.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(note);
          }}
        >
          <Field label="Description (optional)" hint="For example the version, or what it is for.">
            <Textarea name="note" rows={4} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One place to add a file: upload a new one, or pick one that is already stored in the app so it is not stored twice. */
function AddFileDialog({ groupId, maxBytes, needsApproval, library, listed }: {
  groupId: string; maxBytes: number; needsApproval: boolean; library: LibraryFile[]; listed: SharedFile[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const callAdd = useServerFn(addFromLibrary);
  const add = useAction((fileId: string) => callAdd({ data: { groupId, fileId } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : "File added to this group."),
    onDone: () => setOpen(false),
  });
  const words = search.trim().toLowerCase();
  const shown = words ? library.filter((f) => `${f.name} ${f.note}`.toLowerCase().includes(words)) : library;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="h-4 w-4" aria-hidden /> Add a file</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a file</DialogTitle>
          <DialogDescription>
            Share only things like game installers, patches, maps and mods. Anyone with a file's link can download it.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <FileUploader
            groupId={groupId} maxBytes={maxBytes} needsApproval={needsApproval}
            onUploaded={() => setOpen(false)}
            notice={(file) => {
              // Same name and size as a file that is already stored: very likely the same file.
              const same = (f: { name: string; size: number }) => f.size === file.size && f.name === file.name;
              const twin = library.find(same);
              if (listed.some(same)) return <p role="status" className="text-sm text-warn">This group already has a file with this name and size.</p>;
              if (!twin) return null;
              return (
                <div role="status" className="grid gap-2 rounded-md border border-warn/50 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <p>A file with this name and size is already in the app. Add that one instead of uploading it again.</p>
                  <Button type="button" size="sm" disabled={add.isPending} onClick={() => add.mutate(twin.id)}>Add without uploading</Button>
                </div>
              );
            }}
          />
        ) : null}
        {library.length > 0 ? (
          <div className="grid gap-2 border-t border-border pt-4">
            <h3 className="font-semibold">Or pick one that is already in the app</h3>
            <p className="text-sm text-muted-foreground">
              Files other groups on this installation already share. Adding one lists it here too, without storing it a second time.
            </p>
            <Input type="search" aria-label="Search files already in the app" placeholder="Search by name or description" value={search} onChange={(e) => setSearch(e.target.value)} />
            {shown.length === 0 ? <p className="text-sm text-muted-foreground">No file matches that search.</p> : null}
            <ul className="grid max-h-56 gap-2 overflow-y-auto">
              {shown.map((f) => (
                <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={f.name}>{f.name}</p>
                    <p className="label-mono mt-0.5">{formatBytes(f.size)}</p>
                    {f.note ? <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{f.note}</p> : null}
                  </div>
                  <Button type="button" size="sm" variant="outline" disabled={add.isPending} onClick={() => add.mutate(f.id)}>
                    <Plus className="h-4 w-4" aria-hidden /> Add<span className="sr-only"> {f.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
