// Keeps the servers of a connected panel in the installation's own database, so pages load
// without waiting for the panel and keep showing the last known state when it is down.
import { all, getDb, now, one, run, uid } from "../db.server";
import { joinAddress, type PanelKind } from "../panel-fields";
import type { PanelInstance } from "./parse";
import { listInstances } from "./registry.server";

export type HostRow = {
  id: string; group_id: string; address: string; reach: string;
  panel: PanelKind; panel_url: string; panel_user: string; panel_secret: string;
};
export type SyncResult = { ok: true; found: number } | { ok: false; error: string };

const hostRow = (hostId: string) =>
  one<HostRow>("SELECT id, group_id, address, reach, panel, panel_url, panel_user, panel_secret FROM server_hosts WHERE id = ?", hostId);

/**
 * Makes the host's servers match the panel. What an organizer added by hand to a server
 * (its game, password, notes, hidden) is kept; servers gone from the panel are removed.
 */
export function applyInstances(host: Pick<HostRow, "id" | "group_id" | "address" | "reach">, instances: PanelInstance[]): void {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const seen = new Set<string>();
    for (const i of instances) {
      if (seen.has(i.externalId)) continue;
      seen.add(i.externalId);
      const address = joinAddress(host.address, i.port);
      const existing = one<{ id: string }>("SELECT id FROM servers WHERE host_id = ? AND external_id = ?", host.id, i.externalId);
      if (existing) {
        run("UPDATE servers SET name = ?, address = ?, status = ?, players = ?, reach = ? WHERE id = ?", i.name, address, i.status, i.players, host.reach, existing.id);
      } else {
        run(
          "INSERT INTO servers (id, group_id, host_id, external_id, name, address, status, players, reach, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          uid(), host.group_id, host.id, i.externalId, i.name, address, i.status, i.players, host.reach, now(),
        );
      }
    }
    for (const row of all<{ id: string; external_id: string }>("SELECT id, external_id FROM servers WHERE host_id = ?", host.id)) {
      if (!seen.has(row.external_id)) run("DELETE FROM servers WHERE id = ?", row.id);
    }
    run("UPDATE server_hosts SET last_sync_at = ?, last_error = '' WHERE id = ?", now(), host.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const running = new Map<string, Promise<SyncResult>>();
const lastTry = new Map<string, number>();

/** Reads the panel once and stores the result. Several callers at once share one read. */
export function syncHost(hostId: string): Promise<SyncResult> {
  const current = running.get(hostId);
  if (current) return current;
  lastTry.set(hostId, Date.now());
  const job = (async (): Promise<SyncResult> => {
    const host = hostRow(hostId);
    if (!host) return { ok: false, error: "This connection no longer exists." };
    try {
      const instances = await listInstances(host.panel, { url: host.panel_url, user: host.panel_user, secret: host.panel_secret });
      // The connection may have been removed while the panel was answering.
      if (!hostRow(hostId)) return { ok: false, error: "This connection no longer exists." };
      applyInstances(host, instances);
      return { ok: true, found: instances.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : "The panel could not be read.";
      run("UPDATE server_hosts SET last_error = ? WHERE id = ?", message, hostId);
      return { ok: false, error: message };
    }
  })().finally(() => running.delete(hostId));
  running.set(hostId, job);
  return job;
}

const STALE_MS = 60_000;

/** Starts a background refresh for every connection of the group that was not read in the last minute. */
export function refreshStale(groupId: string): void {
  const due = Date.now() - STALE_MS;
  for (const { id } of all<{ id: string }>("SELECT id FROM server_hosts WHERE group_id = ?", groupId)) {
    if ((lastTry.get(id) ?? 0) < due) void syncHost(id).catch((e) => console.error("Panel refresh failed:", e));
  }
}
