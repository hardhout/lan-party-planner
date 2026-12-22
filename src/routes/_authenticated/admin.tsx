import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, str, When } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { deleteLibraryFile, joinGroupAsAdmin, saveSettings, sendTestEmail } from "@/lib/admin.functions";
import { formatBytes } from "@/lib/file-fields";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: ({ context }) => {
    if (!context.user.isAdmin) throw redirect({ to: "/groups" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Installation settings", "Email delivery, address, groups and shared files of this installation."),
  component: Admin,
});

const statusLabel: Record<string, string> = { sent: "Sent", failed: "Failed", not_configured: "Not sent" };

function Admin() {
  const { data } = useSuspenseQuery(adminQuery);
  const callSave = useServerFn(saveSettings);
  const callTest = useServerFn(sendTestEmail);
  type Input = NonNullable<Parameters<typeof callSave>[0]>["data"];
  const save = useAction((d: Input) => callSave({ data: d }), { success: "Settings saved." });
  const test = useAction(() => callTest(), {
    success: (r) => (r.status === "sent" ? "Test email sent. Check your inbox." : undefined),
    onDone: (r) => {
      if (r.status !== "sent") alertFailed(r.status);
    },
  });
  const s = data.smtp;
  const navigate = useNavigate();
  const callJoin = useServerFn(joinGroupAsAdmin);
  const join = useAction((groupId: string) => callJoin({ data: { groupId } }), {
    success: "You are now an organizer of this group.",
  });
  const callDeleteFile = useServerFn(deleteLibraryFile);
  const deleteFile = useAction((id: string) => callDeleteFile({ data: { id } }), { success: "File deleted." });
  const stored = data.files.reduce((sum, f) => sum + f.size, 0);

  return (
    <main className="max-w-2xl">
      <p className="label-mono">Admin</p>
      <h1 className="mt-1 text-3xl font-semibold">Installation settings</h1>
      {!s ? (
        <p className="mt-4 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">
          Email is not set up yet. Invitations and reminders are recorded below but not delivered; you can still copy
          invitation links from a group's Members page.
        </p>
      ) : null}

      <form
        className="mt-6 grid gap-4 rounded-lg border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({
            baseUrl: str(f.get("baseUrl")), host: str(f.get("host")), port: Number(str(f.get("port")) || 587),
            secure: f.get("secure") === "on", user: str(f.get("user")), pass: str(f.get("pass")), from: str(f.get("from")),
          });
        }}
      >
        <h2 className="text-lg font-semibold">Address of this app</h2>
        <Field label="Web address" hint={`Used for links in emails. Currently: ${data.effectiveBaseUrl}`}>
          <Input name="baseUrl" placeholder="https://lan.example.com" defaultValue={data.savedBaseUrl} />
        </Field>
        <h2 className="mt-2 text-lg font-semibold">Email sending (SMTP)</h2>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Field label="Server">
            <Input name="host" placeholder="smtp.example.com" defaultValue={s?.host ?? ""} />
          </Field>
          <Field label="Port">
            <Input name="port" type="number" min={1} max={65535} defaultValue={s?.port ?? 587} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox name="secure" defaultChecked={s?.secure ?? false} /> Use an encrypted connection from the start (port 465)
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username">
            <Input name="user" autoComplete="off" defaultValue={s?.user ?? ""} />
          </Field>
          <Field label="Password" hint={s?.hasPassword ? "Saved. Leave empty to keep it." : "Leave empty if your server needs none."}>
            <Input name="pass" type="password" autoComplete="new-password" />
          </Field>
        </div>
        <Field label="Sender" hint='For example: LAN Party Planner <lan@example.com>'>
          <Input name="from" defaultValue={s?.from ?? ""} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
          <Button type="button" variant="outline" disabled={!s || test.isPending} onClick={() => test.mutate(undefined)}>
            {test.isPending ? "Sending…" : "Send me a test email"}
          </Button>
        </div>
      </form>

      <h2 className="mt-10 text-lg font-semibold">Groups</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every group on this installation, whoever started it. Joining makes you an organizer of that group, and you
        show in its member list.
      </p>
      {data.groups.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nobody has started a group yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card" aria-label="All groups">
          {data.groups.map((g) => (
            <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{g.name}</p>
                <p className="truncate text-muted-foreground">
                  {g.creator ? `Started by ${g.creator} · ` : ""}{g.members} {g.members === 1 ? "member" : "members"} · <When iso={g.created_at} dateOnly />
                  {g.role === "member" ? " · you are a member" : ""}
                </p>
              </div>
              {g.role === "organizer" ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/g/$groupId" params={{ groupId: g.id }}>Open<span className="sr-only"> {g.name}</span></Link>
                </Button>
              ) : (
                <Button
                  size="sm" disabled={join.isPending}
                  onClick={() => join.mutate(g.id, { onSuccess: () => void navigate({ to: "/g/$groupId", params: { groupId: g.id } }) })}
                >
                  {g.role === "member" ? "Become organizer" : "Join as organizer"}<span className="sr-only"> of {g.name}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold">File library</h2>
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
                <p className="truncate text-muted-foreground">{f.groups ? `In: ${f.groups}` : "In no group"}</p>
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

      <h2 className="mt-10 text-lg font-semibold">Recent emails</h2>
      {data.outbox.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nothing has been sent yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card">
          {data.outbox.map((m) => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{m.subject}</p>
                <p className="truncate text-muted-foreground">
                  {m.to_email} · <When iso={m.created_at} />
                  {m.error ? ` · ${m.error}` : ""}
                </p>
              </div>
              <Badge variant={m.status === "sent" ? "secondary" : m.status === "failed" ? "destructive" : "outline"}>
                {statusLabel[m.status] ?? m.status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function alertFailed(status: string) {
  toast.error(status === "failed" ? "The email could not be sent. See the reason under Recent emails." : "Email is not set up yet.");
}
