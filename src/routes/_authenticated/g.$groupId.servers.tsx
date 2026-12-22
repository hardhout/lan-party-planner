import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, ExternalLink, Network as NetworkIcon, Pencil, Plug, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field, When } from "@/components/app/bits";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { HostDialog, HostHeader } from "@/components/app/server-hosts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { pageHead } from "@/lib/head";
import { canRemove, contribution } from "@/lib/permissions";
import { gamesQuery, groupQuery, serversQuery } from "@/lib/queries";
import {
  canRequestAccess, networkLink, SERVER_STATUSES, serverAddress, statusLabel,
  type ServerReach, type ServerStatus,
} from "@/lib/server-fields";
import {
  decideAccess, deleteServer, requestAccess, saveNetwork, saveServer,
  type AccessRequest, type MyRequest, type Network, type Server,
} from "@/lib/servers.functions";

export const Route = createFileRoute("/_authenticated/g/$groupId/servers")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(serversQuery(params.groupId)),
  head: () => pageHead("Servers", "Your group's game servers and how to get onto its LAN-over-internet network."),
  errorComponent: () => <Empty title="Servers could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Servers,
});

const copy = (value: string, what: string) =>
  navigator.clipboard.writeText(value).then(
    () => toast.success(`${what} copied.`),
    () => toast.message(`Copy this ${what.toLowerCase()}`, { description: value }),
  );

const statusTone: Record<ServerStatus, string> = {
  online: "border-primary/60 text-primary",
  offline: "border-border text-muted-foreground",
  maintenance: "border-warn/60 text-warn",
};
const accessLabel = { pending: "Waiting", approved: "Approved", declined: "Declined" } as const;

function Servers() {
  const { groupId } = Route.useParams();
  // While a panel is connected the page keeps itself up to date.
  const { data } = useSuspenseQuery({
    ...serversQuery(groupId),
    refetchInterval: (query) => (query.state.data?.hosts.length ? 30_000 : false),
  });
  const organizer = data.role === "organizer";
  const { user } = Route.useRouteContext();
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const mode = group.permissions.servers;
  const canAdd = contribution(data.role, mode, user.id) !== "refuse";
  // Servers read from a panel are the organizers' to manage.
  const owner = (s: Server) => (s.host_id ? null : s.created_by);
  const networkName = data.network?.name ?? "LAN over internet";
  const connected = data.myRequest?.status === "approved";
  const manual = data.servers.filter((s) => !s.host_id);
  const card = (s: Server) => (
    <ServerCard
      key={s.id} groupId={groupId} server={s}
      canEdit={contribution(data.role, mode, user.id, owner(s)) !== "refuse"}
      canDelete={!s.host_id && canRemove(data.role, mode, user.id, owner(s))}
      networkName={networkName} connected={connected} />
  );

  return (
    <div className="grid gap-12">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Game servers</h2>
          {canAdd ? (
            <div className="flex flex-wrap gap-2">
              {organizer ? <HostDialog groupId={groupId} trigger={<Button variant="outline"><Plug className="h-4 w-4" aria-hidden /> Connect a panel</Button>} /> : null}
              <ServerDialog groupId={groupId} trigger={<Button><Plus className="h-4 w-4" aria-hidden /> Add server</Button>} />
            </div>
          ) : null}
        </div>
        <div className="mt-4 grid gap-8">
          <div className="empty:hidden"><Proposals groupId={groupId} area="servers" /></div>
          {data.servers.length === 0 && data.hosts.length === 0 ? (
            <Empty title="No servers yet">
              {organizer
                ? "Connect your server panel to list everything running on it with live status, or add a single server by hand."
                : canAdd ? "Add your own game server so the group can find it." : "Your organizer hasn't added any servers yet."}
            </Empty>
          ) : null}
          {data.hosts.map((h) => {
            const servers = data.servers.filter((s) => s.host_id === h.id);
            return (
              <div key={h.id} role="group" aria-label={h.name}>
                <HostHeader groupId={groupId} host={h} organizer={organizer} count={servers.length} />
                {servers.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No game servers were found on this panel.</p>
                ) : (
                  <ul className="mt-3 grid gap-3 sm:grid-cols-2">{servers.map(card)}</ul>
                )}
              </div>
            );
          })}
          {manual.length > 0 ? (
            <div role="group" aria-label="Other servers">
              {data.hosts.length > 0 ? <h3 className="mb-3 text-lg font-semibold">Other servers</h3> : null}
              <ul className="grid gap-3 sm:grid-cols-2">{manual.map(card)}</ul>
            </div>
          ) : null}
        </div>
      </section>

      <section id="network" className="scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <NetworkIcon className="h-5 w-5 text-primary" aria-hidden /> LAN over internet
          </h2>
          {organizer ? (
            <NetworkDialog groupId={groupId} network={data.network} trigger={<Button variant="outline">{data.network ? "Edit network" : "Set up network"}</Button>} />
          ) : null}
        </div>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Some older games only find each other on the same local network. A shared private network lets people at home join as if they were in the room.
        </p>
        {data.network ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-5">
              <p className="label-mono">This group uses</p>
              <p className="mt-1 font-display text-2xl font-semibold">{data.network.name}</p>
              {data.network.instructions ? <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{data.network.instructions}</p> : null}
              {data.network.download_url ? (
                <a href={data.network.download_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
                  <ExternalLink className="h-4 w-4" aria-hidden /> Download and setup guide
                </a>
              ) : null}
            </div>
            <MyAccess groupId={groupId} networkName={data.network.name} request={data.myRequest} />
          </div>
        ) : (
          <div className="mt-4">
            <Empty title="No network set up">
              {organizer
                ? "Describe the network your group uses, such as NetBird, ZeroTier or Tailscale. Members can then ask you for access here."
                : "Your organizer hasn't set up a network for this group."}
            </Empty>
          </div>
        )}

        {organizer && data.network ? (
          <div className="mt-8">
            <h3 className="text-lg font-semibold">Access requests</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Add the person to {data.network.name} yourself, then approve here. Your message is shown only to them.
            </p>
            {data.requests.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nobody has asked for access yet.</p>
            ) : (
              <ul className="mt-4 grid gap-3">
                {data.requests.map((r) => <RequestRow key={r.id} groupId={groupId} request={r} />)}
              </ul>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function ServerCard({ groupId, server: s, canEdit, canDelete, networkName, connected }: {
  groupId: string; server: Server; canEdit: boolean; canDelete: boolean; networkName: string; connected: boolean;
}) {
  const callDelete = useServerFn(deleteServer);
  const remove = useAction(() => callDelete({ data: { groupId, id: s.id } }), { success: "Server removed." });
  return (
    <li id={`server-${s.id}`} className={`flex scroll-mt-6 flex-col rounded-lg border border-border bg-card p-4 target:border-primary ${s.hidden ? "opacity-70" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{s.name}</h3>
          {s.game_id && s.game_name ? (
            <Link to="/g/$groupId/games" params={{ groupId }} hash={`game-${s.game_id}`} className="text-sm text-primary underline-offset-4 hover:underline">
              {s.game_name}
            </Link>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-1">
            {canEdit ? (
              <ServerDialog groupId={groupId} server={s} trigger={<Button variant="ghost" size="icon" aria-label={`Edit ${s.name}`}><Pencil className="h-4 w-4" /></Button>} />
            ) : null}
            {!canDelete ? null : (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${s.name}`}
                onClick={() => {
                  if (window.confirm(`Remove ${s.name}?`)) remove.mutate(undefined);
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge variant="outline" className={statusTone[s.status]}>{statusLabel[s.status]}</Badge>
        {s.players ? <Badge variant="outline">{s.players} players</Badge> : null}
        <Badge variant="secondary">{s.reach === "network" ? `Needs ${networkName}` : "Open on the internet"}</Badge>
        {s.hidden ? <Badge variant="outline" className="border-warn/60 text-warn">Hidden from members</Badge> : null}
      </div>
      <CopyRow label="Address" value={s.address} />
      {s.join_password ? <CopyRow label="Password" value={s.join_password} /> : null}
      {s.notes ? <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{s.notes}</p> : null}
      {s.reach === "network" && !connected ? (
        <p className="mt-3 text-sm text-warn">
          You can only reach this server through {networkName}.{" "}
          <a href="#network" className="text-primary underline-offset-4 hover:underline">Get access</a>
        </p>
      ) : null}
    </li>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-surface/60 py-1.5 pr-1.5 pl-3">
      <div className="min-w-0">
        <p className="label-mono">{label}</p>
        <p className="truncate font-mono text-sm">{value}</p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => void copy(value, label)}>
        <Copy className="h-4 w-4" aria-hidden /> Copy<span className="sr-only"> {label.toLowerCase()}</span>
      </Button>
    </div>
  );
}

function MyAccess({ groupId, networkName, request }: { groupId: string; networkName: string; request: MyRequest | null }) {
  const [note, setNote] = useState("");
  const call = useServerFn(requestAccess);
  const ask = useAction(() => call({ data: { groupId, note } }), {
    success: (r) => (r.emailed ? "Request sent. The organizers have been emailed." : "Request sent. An organizer will see it here."),
    onDone: () => setNote(""),
  });
  const status = request?.status ?? null;
  return (
    <div className="rounded-lg border border-primary/30 bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Your access</h3>
        {status ? (
          <Badge variant={status === "approved" ? "default" : "outline"} className={status === "pending" ? "border-warn/60 text-warn" : ""}>
            {accessLabel[status]}
          </Badge>
        ) : null}
      </div>
      {status === "pending" ? (
        <p className="mt-2 text-sm text-muted-foreground">
          You asked for access on <When iso={request?.created_at ?? ""} dateOnly />. An organizer still has to approve it.
        </p>
      ) : null}
      {status === "approved" ? <p className="mt-2 text-sm text-muted-foreground">You have access to {networkName}.</p> : null}
      {status === "declined" ? <p className="mt-2 text-sm text-muted-foreground">Your last request was declined. You can ask again.</p> : null}
      {request?.reply ? (
        <div className="mt-3 rounded-md border border-border bg-surface/60 p-3">
          <p className="label-mono">Message from your organizer</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{request.reply}</p>
        </div>
      ) : null}
      {canRequestAccess(true, status) ? (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate(undefined);
          }}
        >
          <Field label="Note for the organizer (optional)" hint={`For example the email address or device name you use for ${networkName}.`}>
            <Textarea name="note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button type="submit" disabled={ask.isPending} className="justify-self-start">
            {ask.isPending ? "Sending…" : "Request access"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function RequestRow({ groupId, request }: { groupId: string; request: AccessRequest }) {
  const [reply, setReply] = useState(request.reply);
  const call = useServerFn(decideAccess);
  const decide = useAction(
    (status: "approved" | "declined") => call({ data: { groupId, requestId: request.id, status, reply } }),
    { success: "Request updated." },
  );
  const { status } = request;
  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{request.name}</p>
          <p className="truncate text-sm text-muted-foreground">{request.email} · asked <When iso={request.created_at} dateOnly /></p>
        </div>
        <Badge variant={status === "approved" ? "default" : "outline"} className={status === "pending" ? "border-warn/60 text-warn" : ""}>
          {accessLabel[status]}
        </Badge>
      </div>
      {request.note ? <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">“{request.note}”</p> : null}
      <div className="mt-3">
        <Field label={`Message for ${request.name} (optional)`} hint="A setup key, invitation link or the reason for declining.">
          <Textarea rows={2} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate("approved")}>
          {status === "approved" ? "Save message" : "Approve"}
        </Button>
        {status !== "declined" ? (
          <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate("declined")}>
            {status === "approved" ? "Withdraw access" : "Decline"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

const NO_GAME = "none";

function ServerDialog({ groupId, server, trigger }: { groupId: string; server?: Server; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{server ? "Edit server" : "Add a server"}</DialogTitle>
          <DialogDescription>
            {server?.host_id
              ? "The name, address and status come from your panel. Add what the panel doesn't know."
              : "Everyone in the group can see the address and password."}
          </DialogDescription>
        </DialogHeader>
        {open ? <ServerForm groupId={groupId} {...(server ? { server } : {})} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ServerForm({ groupId, server, onDone }: { groupId: string; server?: Server; onDone: () => void }) {
  const games = useQuery(gamesQuery(groupId));
  const [form, setForm] = useState({
    name: server?.name ?? "", gameId: server?.game_id ?? NO_GAME, address: server?.address ?? "",
    joinPassword: server?.join_password ?? "", status: server?.status ?? ("online" as ServerStatus),
    reach: server?.reach ?? ("internet" as ServerReach), notes: server?.notes ?? "", hidden: !!server?.hidden,
  });
  const synced = !!server?.host_id;
  const [addressError, setAddressError] = useState("");
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const call = useServerFn(saveServer);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : server ? "Server updated." : "Server added."), onDone,
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const address = serverAddress.safeParse(form.address);
        if (!address.success) {
          setAddressError("Enter an address without spaces, such as play.example.com:27015 or 192.168.1.20.");
          return;
        }
        save.mutate({
          groupId, ...(server ? { id: server.id } : {}), name: form.name,
          gameId: form.gameId === NO_GAME ? null : form.gameId, address: address.data,
          joinPassword: form.joinPassword, status: form.status, reach: form.reach, notes: form.notes, hidden: form.hidden,
        });
      }}
    >
      {synced ? null : (
      <Field label="Name">
        <Input name="name" required maxLength={120} placeholder="Friday night server" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      )}
      <Field label="Game">
        <Select
          value={form.gameId}
          onValueChange={(gameId) => {
            // A game marked as needing the network suggests the same for its server.
            const game = games.data?.find((g) => g.id === gameId);
            set({ gameId, ...(game?.needs_network && !synced ? { reach: "network" as ServerReach } : {}) });
          }}
        >
          <SelectTrigger className="w-full" aria-label="Game"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_GAME}>No game from the library</SelectItem>
            {games.data?.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      {synced ? (
        <Field label="Password (optional)">
          <Input name="joinPassword" maxLength={200} autoComplete="off" value={form.joinPassword} onChange={(e) => set({ joinPassword: e.target.value })} />
        </Field>
      ) : (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Address" hint="Host name or IP address, with the port if needed.">
          <Input
            name="address" required maxLength={255} autoComplete="off" placeholder="play.example.com:27015" value={form.address}
            aria-invalid={!!addressError} aria-describedby={addressError ? "server-address-error" : undefined}
            onChange={(e) => { set({ address: e.target.value }); setAddressError(""); }}
          />
        </Field>
        <Field label="Password (optional)">
          <Input name="joinPassword" maxLength={200} autoComplete="off" value={form.joinPassword} onChange={(e) => set({ joinPassword: e.target.value })} />
        </Field>
      </div>
      )}
      {addressError ? <p id="server-address-error" role="alert" className="text-sm text-destructive">{addressError}</p> : null}
      {synced ? null : (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Status" hint="You set this by hand.">
          <Select value={form.status} onValueChange={(v) => set({ status: v as ServerStatus })}>
            <SelectTrigger className="w-full" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SERVER_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="How people reach it">
          <Select value={form.reach} onValueChange={(v) => set({ reach: v as ServerReach })}>
            <SelectTrigger className="w-full" aria-label="How people reach it"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="internet">Open on the internet</SelectItem>
              <SelectItem value="network">Only over LAN over internet</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      )}
      <Field label="Notes (optional)" hint="Mods, map rotation or anything else people should know.">
        <Textarea name="notes" rows={3} maxLength={2000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {synced ? (
        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox className="mt-0.5" checked={form.hidden} onCheckedChange={(c) => set({ hidden: c === true })} />
          <span>
            Hide from members
            <span className="block text-xs text-muted-foreground">For servers on your panel that aren't meant for this group.</span>
          </span>
        </label>
      ) : null}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : server ? "Save changes" : "Add server"}
      </Button>
    </form>
  );
}

function NetworkDialog({ groupId, network, trigger }: { groupId: string; network: Network | null; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", instructions: "", downloadUrl: "" });
  const [linkError, setLinkError] = useState("");
  const call = useServerFn(saveNetwork);
  const save = useAction(() => call({ data: { groupId, ...form } }), {
    success: (r) => (r.configured ? "Network saved." : "Network switched off."),
    onDone: () => setOpen(false),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setForm({ name: network?.name ?? "", instructions: network?.instructions ?? "", downloadUrl: network?.download_url ?? "" });
          setLinkError("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>LAN over internet</DialogTitle>
          <DialogDescription>Tell members which network your group uses and how to get on it.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!networkLink.safeParse(form.downloadUrl).success) {
              setLinkError("Enter a complete http:// or https:// link, without a username or password.");
              return;
            }
            save.mutate(undefined);
          }}
        >
          <Field label="Network name" hint={network ? "Clear the name and save to switch this off." : "For example NetBird, ZeroTier or Tailscale."}>
            <Input name="name" maxLength={80} required={!network} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="How to get connected" hint="Steps members follow after you approve them.">
            <Textarea name="instructions" rows={5} maxLength={4000} value={form.instructions} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} />
          </Field>
          <Field label="Download or setup link (optional)">
            <Input
              name="downloadUrl" type="url" maxLength={2000} placeholder="https://" value={form.downloadUrl}
              aria-invalid={!!linkError} aria-describedby={linkError ? "network-link-error" : undefined}
              onChange={(e) => { setForm((f) => ({ ...f, downloadUrl: e.target.value })); setLinkError(""); }}
            />
          </Field>
          {linkError ? <p id="network-link-error" role="alert" className="text-sm text-destructive">{linkError}</p> : null}
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save network"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
