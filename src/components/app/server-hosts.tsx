import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { Field, When } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { deleteHost, refreshHost, saveHost } from "@/lib/hosts.functions";
import { hostAddress, keepsSavedSecret, PANELS, panelInfo, panelUrl, type PanelKind } from "@/lib/panel-fields";
import type { ServerReach } from "@/lib/server-fields";
import type { Host } from "@/lib/servers.functions";

/** The heading above the servers that come from one connected panel. */
export function HostHeader({ groupId, host, organizer, count }: { groupId: string; host: Host; organizer: boolean; count: number }) {
  const callRefresh = useServerFn(refreshHost);
  const callDelete = useServerFn(deleteHost);
  const refresh = useAction(() => callRefresh({ data: { groupId, id: host.id } }), {
    success: (r) => (r.ok ? `Up to date. ${r.found} ${r.found === 1 ? "server" : "servers"} found.` : undefined),
  });
  const remove = useAction(() => callDelete({ data: { groupId, id: host.id } }), { success: "Connection removed." });
  return (
    <div className="rounded-lg border border-border bg-surface/60 p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{host.name}</h3>
          <p className="truncate font-mono text-sm text-muted-foreground">{host.address}</p>
        </div>
        {organizer ? (
          <div className="flex shrink-0 gap-1">
            <Button variant="ghost" size="icon" aria-label={`Refresh ${host.name}`} disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)}>
              <RefreshCw className={`h-4 w-4 ${refresh.isPending ? "animate-spin" : ""}`} />
            </Button>
            <HostDialog groupId={groupId} host={host} trigger={<Button variant="ghost" size="icon" aria-label={`Edit ${host.name}`}><Pencil className="h-4 w-4" /></Button>} />
            <Button
              variant="ghost" size="icon" aria-label={`Remove ${host.name}`} disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Remove ${host.name} and the ${count} ${count === 1 ? "server" : "servers"} read from it?`)) remove.mutate(undefined);
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <Badge variant="secondary">{panelInfo[host.panel].label}</Badge>
        {host.last_sync_at ? <span>Status read <When iso={host.last_sync_at} /></span> : <span>Not read yet</span>}
      </div>
      {host.last_error ? (
        <p role="status" className="mt-3 flex items-start gap-2 text-sm text-warn">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {organizer ? host.last_error : "The live status can't be read right now."} What you see below is the last known state.
          </span>
        </p>
      ) : null}
    </div>
  );
}

export function HostDialog({ groupId, host, trigger }: { groupId: string; host?: Host; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{host ? "Edit panel connection" : "Connect a server panel"}</DialogTitle>
          <DialogDescription>
            The servers on your panel are listed here with their live status. The sign-in details stay on this installation and are never shown again.
          </DialogDescription>
        </DialogHeader>
        {open ? <HostForm groupId={groupId} {...(host ? { host } : {})} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function HostForm({ groupId, host, onDone }: { groupId: string; host?: Host; onDone: () => void }) {
  const [form, setForm] = useState({
    name: host?.name ?? "", address: host?.address ?? "", panel: host?.panel ?? ("amp" as PanelKind),
    panelUrl: host?.panel_url ?? "", panelUser: host?.panel_user ?? "", panelSecret: "",
    reach: host?.reach ?? ("internet" as ServerReach),
  });
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError("");
  };
  const info = panelInfo[form.panel];
  // The saved password or key is only reused for the panel, address and account it was entered for.
  const keepsSecret = host !== undefined && keepsSavedSecret(host, { ...form, panelUser: info.userLabel ? form.panelUser : "" });
  const call = useServerFn(saveHost);
  const save = useAction(() => call({ data: { groupId, ...(host ? { id: host.id } : {}), ...form, panelUser: info.userLabel ? form.panelUser : "" } }), {
    success: (r) => (r.ok ? `Connected. ${r.found} ${r.found === 1 ? "server" : "servers"} found.` : undefined),
    onDone: (r) => (r.ok ? onDone() : setError(r.error)),
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!hostAddress.safeParse(form.address).success) {
          setError("Enter the players' address as a host name or IP address only, such as play.example.com, without http:// or a port.");
          return;
        }
        if (!panelUrl.safeParse(form.panelUrl).success) {
          setError("Enter the panel address as a complete http:// or https:// link, without a username or password in it.");
          return;
        }
        save.mutate(undefined);
      }}
    >
      <Field label="Name" hint="What your group calls this machine.">
        <Input name="name" required maxLength={120} placeholder="Basement server" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Address players connect to" hint="Host name or IP address. Each server's own port is added for you.">
        <Input name="address" required maxLength={255} autoComplete="off" placeholder="play.example.com" value={form.address} onChange={(e) => set({ address: e.target.value })} />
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
      <Field label="Panel">
        <Select value={form.panel} onValueChange={(v) => set({ panel: v as PanelKind })}>
          <SelectTrigger className="w-full" aria-label="Panel"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PANELS.map((p) => <SelectItem key={p} value={p}>{panelInfo[p].label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Panel address" hint={info.urlHint}>
        <Input name="panelUrl" type="url" required maxLength={2000} autoComplete="off" placeholder="https://" value={form.panelUrl} onChange={(e) => set({ panelUrl: e.target.value })} />
      </Field>
      {info.userLabel ? (
        <Field label={info.userLabel}>
          <Input name="panelUser" required maxLength={200} autoComplete="off" value={form.panelUser} onChange={(e) => set({ panelUser: e.target.value })} />
        </Field>
      ) : null}
      <Field label={info.secretLabel} hint={keepsSecret ? "Leave empty to keep the saved one." : host ? "Needed again because the panel, its address or its account changed." : info.secretHint}>
        <Input name="panelSecret" type="password" required={!keepsSecret} maxLength={500} autoComplete="new-password" value={form.panelSecret} onChange={(e) => set({ panelSecret: e.target.value })} />
      </Field>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Connecting…" : host ? "Save and reconnect" : "Connect"}
      </Button>
    </form>
  );
}
