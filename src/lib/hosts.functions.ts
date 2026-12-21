import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { now, one, run, uid } from "./db.server";
import { requireOrganizer } from "./auth.server";
import { hostAddress, keepsSavedSecret, PANELS, panelUrl } from "./panel-fields";
import { listInstances } from "./panels/registry.server";
import { applyInstances, syncHost } from "./panels/sync.server";
import { SERVER_REACH } from "./server-fields";

const id = z.string().min(1).max(64);

/**
 * Connects a group to a game server panel, or changes the connection. The panel is read first:
 * nothing is saved unless it answers, so a wrong address or password never replaces a working one.
 */
export const saveHost = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      groupId: id, id: id.optional(), name: z.string().trim().min(1).max(120), address: hostAddress,
      panel: z.enum(PANELS), panelUrl, panelUser: z.string().trim().max(200),
      // Empty while editing means "keep the saved one" (same panel, address and account only); it is never sent back to the browser.
      panelSecret: z.string().max(500), reach: z.enum(SERVER_REACH),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    const saved = data.id
      ? one<{ panel_secret: string; panel: string; panel_url: string; panel_user: string }>(
          "SELECT panel_secret, panel, panel_url, panel_user FROM server_hosts WHERE id = ? AND group_id = ?", data.id, data.groupId,
        )
      : undefined;
    if (data.id && !saved) throw new Error("This connection no longer exists.");
    // A saved secret is never sent to an address other than the one it was entered for.
    if (saved && !data.panelSecret && !keepsSavedSecret(saved, data)) {
      return { ok: false as const, error: "You changed the panel, its address or its account. Enter the password or API key again." };
    }
    const secret = data.panelSecret || saved?.panel_secret || "";
    if (!secret) return { ok: false as const, error: "Enter the password or API key for the panel." };
    if (data.panel === "amp" && !data.panelUser) return { ok: false as const, error: "Enter the AMP username." };

    let instances;
    try {
      instances = await listInstances(data.panel, { url: data.panelUrl, user: data.panelUser, secret });
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : "The panel could not be read." };
    }

    const hostId = data.id ?? uid();
    const v = [data.name, data.address, data.panel, data.panelUrl, data.panelUser, secret, data.reach] as const;
    if (data.id) {
      run("UPDATE server_hosts SET name = ?, address = ?, panel = ?, panel_url = ?, panel_user = ?, panel_secret = ?, reach = ? WHERE id = ?", ...v, hostId);
    } else {
      run(
        "INSERT INTO server_hosts (name, address, panel, panel_url, panel_user, panel_secret, reach, id, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ...v, hostId, data.groupId, now(),
      );
    }
    applyInstances({ id: hostId, group_id: data.groupId, address: data.address, reach: data.reach }, instances);
    return { ok: true as const, found: instances.length };
  });

export const refreshHost = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    if (!one("SELECT 1 FROM server_hosts WHERE id = ? AND group_id = ?", data.id, data.groupId)) throw new Error("This connection no longer exists.");
    return syncHost(data.id);
  });

/** Removes the connection together with the servers that came from it. */
export const deleteHost = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ groupId: id, id }).parse(d))
  .handler(async ({ data }) => {
    requireOrganizer(data.groupId);
    run("DELETE FROM servers WHERE host_id = ? AND group_id = ?", data.id, data.groupId);
    run("DELETE FROM server_hosts WHERE id = ? AND group_id = ?", data.id, data.groupId);
    return { ok: true };
  });
