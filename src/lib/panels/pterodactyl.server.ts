import { panelJson } from "./http.server";
import { pterodactylServers, pterodactylState, pterodactylStatus, type PanelInstance } from "./parse";
import type { PanelConnection } from "./registry.server";

/** Lists the servers the API key's account can see, then asks each one whether it is running. */
export async function listPterodactyl(conn: PanelConnection): Promise<PanelInstance[]> {
  const get = (path: string) =>
    panelJson(`${conn.url}/api/client${path}`, {
      method: "GET",
      headers: { authorization: `Bearer ${conn.secret}`, accept: "Application/vnd.pterodactyl.v1+json" },
    });
  const servers = pterodactylServers(await get("?per_page=100"));
  return Promise.all(
    servers.map(async (s) => {
      const state = s.blocked ? null : pterodactylState(await get(`/servers/${encodeURIComponent(s.identifier)}/resources`).catch(() => null));
      return { externalId: s.identifier, name: s.name, port: s.port, status: pterodactylStatus(state, s.blocked), players: "" };
    }),
  );
}
