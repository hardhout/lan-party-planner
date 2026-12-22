import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Link2, Pencil, ShieldAlert, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field, When } from "@/components/app/bits";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { cleanFileName, formatBytes } from "@/lib/file-fields";
import { deleteFile, saveFileNote, type SharedFile } from "@/lib/files.functions";
import { pageHead } from "@/lib/head";
import { canRemove, contribution } from "@/lib/permissions";
import { filesQuery, groupQuery } from "@/lib/queries";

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
  const callDelete = useServerFn(deleteFile);
  const remove = useAction((id: string) => callDelete({ data: { groupId, id } }), { success: "File removed." });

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
      <h2 className="text-xl font-semibold">Files</h2>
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

      {outcome !== "refuse" ? <UploadForm groupId={groupId} maxBytes={data.maxBytes} needsApproval={outcome === "propose"} /> : null}

      <div className="mt-6">
        <Proposals groupId={groupId} area="files" />
        {data.items.length === 0 ? (
          <Empty title="No files yet">
            {outcome !== "refuse" ? "Upload game installers, patches or maps so everyone has them before the party." : "Nothing has been shared yet."}
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {data.items.map((f) => (
              <li key={f.id} className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold" title={f.name}>{f.name}</h3>
                  <p className="label-mono mt-1">
                    {formatBytes(f.size)} · {f.by ? `${f.by} · ` : ""}<When iso={f.created_at} dateOnly /> · {f.downloads} {f.downloads === 1 ? "download" : "downloads"}
                  </p>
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
                  {canRemove(group.role, mode, user.id, f.created_by) ? (
                    <Button
                      variant="ghost" size="icon" aria-label={`Remove ${f.name}`}
                      onClick={() => {
                        if (window.confirm(`Remove ${f.name}? Its download link stops working.`)) remove.mutate(f.id);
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

function UploadForm({ groupId, maxBytes, needsApproval }: { groupId: string; maxBytes: number; needsApproval: boolean }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  const tooBig = file !== null && file.size > maxBytes;
  const busy = progress !== null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!file || tooBig || !confirmed || busy) return;
    const name = cleanFileName(file.name);
    if (!name) return void toast.error("That file has no usable name.");
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("POST", `/api/files/upload?${new URLSearchParams({ groupId, name, note })}`);
    xhr.setRequestHeader("x-lpp-upload", "1");
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.responseType = "json";
    xhr.upload.onprogress = (ev) => setProgress(ev.lengthComputable ? Math.round((ev.loaded / ev.total) * 100) : 0);
    const finish = () => {
      request.current = null;
      setProgress(null);
    };
    xhr.onerror = () => {
      finish();
      toast.error("The upload did not complete. Check the connection and try again.");
    };
    xhr.onabort = finish;
    xhr.onload = () => {
      finish();
      const body = xhr.response as { pending?: boolean; error?: string } | null;
      if (xhr.status !== 200) return void toast.error(body?.error ?? "The upload did not complete. Try again.");
      toast.success(body?.pending ? SENT_FOR_APPROVAL : "File shared.");
      setFile(null);
      setNote("");
      setConfirmed(false);
      if (input.current) input.current.value = "";
      void queryClient.invalidateQueries();
    };
    setProgress(0);
    xhr.send(file);
  };

  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 rounded-lg border border-border bg-card p-4">
      <h3 className="text-lg font-semibold">Share a file</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="File" hint={`Up to ${formatBytes(maxBytes)} per file.`}>
          <Input ref={input} type="file" name="file" required disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {tooBig ? <span className="text-xs font-normal text-destructive">This file is larger than the {formatBytes(maxBytes)} this installation accepts.</span> : null}
        </Field>
        <Field label="Description (optional)" hint="For example the version, or what it is for.">
          <Input name="note" maxLength={500} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox id="not-sensitive" className="mt-0.5" disabled={busy} checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
        <Label htmlFor="not-sensitive" className="font-normal leading-snug">
          This file contains nothing private or sensitive and, as far as I know, no virus or other malware. I understand that anyone with its link can download it.
        </Label>
      </div>
      {busy ? (
        <div className="grid gap-1.5">
          <Progress value={progress} aria-label="Upload progress" />
          <p className="text-sm text-muted-foreground" aria-live="polite">Uploading… {progress}%. Keep this page open.</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!file || tooBig || !confirmed || busy}><Upload className="h-4 w-4" aria-hidden /> Upload</Button>
        {busy ? <Button type="button" variant="outline" onClick={() => request.current?.abort()}>Cancel</Button> : null}
        {needsApproval ? <p className="text-sm text-muted-foreground">An organizer approves it before the group sees it.</p> : null}
      </div>
    </form>
  );
}
