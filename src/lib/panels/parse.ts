// Turns what a panel answers into the app's own idea of a server. Pure, so it is tested without a panel.
import { z } from "zod";
import type { ServerStatus } from "../server-fields";

export type PanelInstance = { externalId: string; name: string; port: number | null; status: ServerStatus; players: string };

const portOf = (endpoint: string): number | null => {
  const port = Number(/:(\d{1,5})$/.exec(endpoint.trim())?.[1] ?? NaN);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
};

// ---- AMP (CubeCoders) ----

const ampInstance = z.object({
  InstanceID: z.string().min(1),
  InstanceName: z.string().nullish(),
  FriendlyName: z.string().nullish(),
  Module: z.string().nullish(),
  Running: z.boolean().nullish(),
  AppState: z.number().nullish(),
  ApplicationEndpoints: z.array(z.object({ DisplayName: z.string().nullish(), Endpoint: z.string().nullish() })).nullish(),
  Metrics: z.record(z.string(), z.object({ RawValue: z.number().nullish(), MaxValue: z.number().nullish() }).nullish()).nullish(),
});
type AmpInstance = z.infer<typeof ampInstance>;

/** AMP's application states: 20 is ready, 45 and 50 are asleep until someone connects, the rest of this list is busy. */
const AMP_BUSY = [5, 7, 10, 30, 40, 60, 70, 75, 80, 250];
export function ampStatus(running: boolean, appState: number | null): ServerStatus {
  if (!running) return "offline";
  if (appState === null || appState === 20 || appState === 45 || appState === 50) return "online";
  return AMP_BUSY.includes(appState) ? "maintenance" : "offline";
}

const NOT_FOR_PLAYERS = /sftp|ftp|rcon|query|web|admin|management|console/i;
/** The port players join on: the endpoint AMP calls the application's address, never a file or admin port. */
export function ampPort(endpoints: { DisplayName?: string | null | undefined; Endpoint?: string | null | undefined }[]): number | null {
  const usable = endpoints
    .map((e) => ({ name: e.DisplayName ?? "", port: portOf(e.Endpoint ?? "") }))
    .filter((e) => e.port !== null && !NOT_FOR_PLAYERS.test(e.name));
  return (usable.find((e) => /application|game|server address/i.test(e.name)) ?? usable[0])?.port ?? null;
}

function fromAmp(i: AmpInstance): PanelInstance {
  const status = ampStatus(i.Running ?? false, i.AppState ?? null);
  const users = i.Metrics?.["Active Users"];
  const max = users?.MaxValue ?? 0;
  return {
    externalId: i.InstanceID,
    name: (i.FriendlyName || i.InstanceName || "Unnamed server").slice(0, 120),
    port: ampPort(i.ApplicationEndpoints ?? []),
    status,
    players: status === "online" && users && max > 0 ? `${users.RawValue ?? 0}/${max}` : "",
  };
}

/** Reads AMP's instance list, with or without the controller's grouping, leaving out AMP's own controller instance. */
export function ampInstances(raw: unknown): PanelInstance[] {
  const found: PanelInstance[] = [];
  const add = (item: unknown) => {
    const parsed = ampInstance.safeParse(item);
    if (parsed.success && parsed.data.Module !== "ADS") found.push(fromAmp(parsed.data));
  };
  for (const item of z.array(z.unknown()).parse(raw)) {
    const group = z.object({ AvailableInstances: z.array(z.unknown()) }).safeParse(item);
    if (group.success) group.data.AvailableInstances.forEach(add);
    else add(item);
  }
  return found;
}

// ---- Pterodactyl ----

const pterodactylList = z.object({
  data: z.array(z.object({
    attributes: z.object({
      identifier: z.string().min(1),
      name: z.string(),
      is_suspended: z.boolean().nullish(),
      is_installing: z.boolean().nullish(),
      relationships: z.object({
        allocations: z.object({
          data: z.array(z.object({ attributes: z.object({ port: z.number(), is_default: z.boolean().nullish() }) })),
        }).nullish(),
      }).nullish(),
    }),
  })),
});

export type PterodactylServer = { identifier: string; name: string; port: number | null; blocked: boolean };

export function pterodactylServers(raw: unknown): PterodactylServer[] {
  return pterodactylList.parse(raw).data.map(({ attributes: a }) => {
    const ports = a.relationships?.allocations?.data.map((d) => d.attributes) ?? [];
    return {
      identifier: a.identifier,
      name: (a.name || "Unnamed server").slice(0, 120),
      port: (ports.find((p) => p.is_default) ?? ports[0])?.port ?? null,
      blocked: !!a.is_suspended || !!a.is_installing,
    };
  });
}

/** `state` is Pterodactyl's power state, or null when it could not be read. */
export function pterodactylStatus(state: string | null, blocked: boolean): ServerStatus {
  if (blocked) return "maintenance";
  if (state === "running") return "online";
  return state === "starting" || state === "stopping" ? "maintenance" : "offline";
}

export function pterodactylState(raw: unknown): string | null {
  return z.object({ attributes: z.object({ current_state: z.string() }) }).safeParse(raw).data?.attributes.current_state ?? null;
}
