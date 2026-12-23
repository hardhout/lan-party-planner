import { useId, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/app/bits";
import { SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { cleanFileName, formatBytes } from "@/lib/file-fields";

export type Uploaded = { id: string | null; pending: boolean; name: string; size: number };

/**
 * Uploads one file to a group's Files, with the "nothing sensitive, no malware" confirmation.
 * Not a form of its own, so it can sit inside another form.
 */
export function FileUploader({ groupId, maxBytes, needsApproval, onUploaded, notice }: {
  groupId: string; maxBytes: number; needsApproval: boolean;
  onUploaded: (file: Uploaded) => void;
  /** Something to say about the chosen file, such as that it is already stored here. */
  notice?: (file: { name: string; size: number }) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const confirmId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  const tooBig = file !== null && file.size > maxBytes;
  const busy = progress !== null;

  const upload = () => {
    if (!file || tooBig || !confirmed || busy) return;
    const name = cleanFileName(file.name);
    if (!name) return void toast.error("That file has no usable name.");
    const size = file.size;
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
      const body = xhr.response as { pending?: boolean; id?: string; error?: string } | null;
      if (xhr.status !== 200) return void toast.error(body?.error ?? "The upload did not complete. Try again.");
      toast.success(body?.pending ? SENT_FOR_APPROVAL : "File shared.");
      setFile(null);
      setNote("");
      setConfirmed(false);
      if (input.current) input.current.value = "";
      void queryClient.invalidateQueries();
      onUploaded({ id: body?.id ?? null, pending: body?.pending === true, name, size });
    };
    setProgress(0);
    xhr.send(file);
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="File" hint={`Up to ${formatBytes(maxBytes)} per file.`}>
          <Input ref={input} type="file" name="file" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {tooBig ? <span className="text-xs font-normal text-destructive">This file is larger than the {formatBytes(maxBytes)} this installation accepts.</span> : null}
        </Field>
        <Field label="Description (optional)" hint="For example the version, or what it is for.">
          <Input name="note" maxLength={500} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {file && notice ? notice({ name: cleanFileName(file.name), size: file.size }) : null}
      <div className="flex items-start gap-2.5">
        <Checkbox id={confirmId} className="mt-0.5" disabled={busy} checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
        <Label htmlFor={confirmId} className="font-normal leading-snug">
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
        <Button type="button" disabled={!file || tooBig || !confirmed || busy} onClick={upload}><Upload className="h-4 w-4" aria-hidden /> Upload</Button>
        {busy ? <Button type="button" variant="outline" onClick={() => request.current?.abort()}>Cancel</Button> : null}
        {needsApproval ? <p className="text-sm text-muted-foreground">An organizer approves it before the group sees it.</p> : null}
      </div>
    </div>
  );
}
