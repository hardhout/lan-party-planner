import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, str, When } from "@/components/app/bits";
import { GameFields, gameDetailsOf, initialForm, LINK_ERROR, type GameForm } from "@/components/app/game-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { deleteLibraryFile, deleteLibraryGame, type getAdmin, joinGroupAsAdmin, saveLibraryGame, saveSettings, sendTestEmail, setGameCustom } from "@/lib/admin.functions";
import { formatBytes } from "@/lib/file-fields";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: ({ context }) => {
    if (!context.user.isAdmin) throw redirect({ to: "/groups" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Installation settings", "Email delivery, address, groups, games and shared files of this installation."),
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
  const callCustom = useServerFn(setGameCustom);
  const markCustom = useAction((d: { id: string; custom: boolean }) => callCustom({ data: d }), {
    success: (r) => (r.custom ? "Marked as a custom game. Other groups can now add it." : "No longer a custom game."),
  });
  const callDeleteGame = useServerFn(deleteLibraryGame);
  const deleteGame = useAction((id: string) => callDeleteGame({ data: { id } }), { success: "Game deleted." });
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

      <h2 className="mt-10 text-lg font-semibold">Games</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every game on this installation. A custom game (one that is not from Steam) is stored once and shared: other
        groups add it from the library, and only you and whoever added it can change its details. Games that are not
        custom stay with their own group.
      </p>
      {data.games.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No games have been added yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card" aria-label="All games">
          {data.games.map((g) => (
            <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium" title={g.name}>{g.name}</span>
                  {g.custom ? <Badge variant="secondary" className="shrink-0">Custom</Badge> : null}
                </div>
                <p className="truncate text-muted-foreground">
                  {g.by ? `Added by ${g.by} · ` : ""}{g.groups ? `In: ${g.groups}` : "In no group"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {g.custom ? (
                  <>
                    {g.group_count <= 1 ? (
                      <Button size="sm" variant="ghost" disabled={markCustom.isPending} onClick={() => markCustom.mutate({ id: g.id, custom: false })}>
                        Not custom<span className="sr-only"> {g.name}</span>
                      </Button>
                    ) : null}
                    <EditGame game={g} />
                    <Button
                      variant="ghost" size="icon" aria-label={`Delete ${g.name}`} disabled={deleteGame.isPending}
                      onClick={() => {
                        if (window.confirm(`Delete ${g.name} for every group? Events and servers that use it lose the game.`)) deleteGame.mutate(g.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" disabled={markCustom.isPending} onClick={() => markCustom.mutate({ id: g.id, custom: true })}>
                    Mark as custom<span className="sr-only"> {g.name}</span>
                  </Button>
                )}
              </div>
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

type AdminGame = Awaited<ReturnType<typeof getAdmin>>["games"][number];

/** The admin changes a shared custom game for every group that lists it. */
function EditGame({ game }: { game: AdminGame }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${game.name}`}><Pencil className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit custom game</DialogTitle>
          <DialogDescription>What you change shows in every group that has this game.</DialogDescription>
        </DialogHeader>
        {open ? <EditGameForm game={game} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function EditGameForm({ game, onDone }: { game: AdminGame; onDone: () => void }) {
  const [form, setForm] = useState<GameForm>(() => initialForm(game));
  const [linkError, setLinkError] = useState("");
  const set = (patch: Partial<GameForm>) => setForm((f) => ({ ...f, ...patch }));
  const call = useServerFn(saveLibraryGame);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), { success: "Game updated.", onDone });
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const details = gameDetailsOf(form);
        if (!details) return setLinkError(LINK_ERROR);
        setLinkError("");
        save.mutate({ id: game.id, ...details });
      }}
    >
      <Field label="Name">
        <Input name="name" required maxLength={120} autoComplete="off" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <GameFields form={form} set={set} linkError={linkError} clearLinkError={() => setLinkError("")} />
      <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}

function alertFailed(status: string) {
  toast.error(status === "failed" ? "The email could not be sent. See the reason under Recent emails." : "Email is not set up yet.");
}
