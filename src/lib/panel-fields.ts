import { z } from "zod";
import { eventLink } from "./event-fields";

/** Game server control panels this app can read a server list from. Add a panel here and in `panels/registry.server.ts`. */
export const PANELS = ["amp", "pterodactyl"] as const;
export type PanelKind = (typeof PANELS)[number];

export const panelInfo: Record<PanelKind, { label: string; userLabel: string | null; secretLabel: string; urlHint: string; secretHint: string }> = {
  amp: {
    label: "AMP (CubeCoders)",
    userLabel: "AMP username",
    secretLabel: "AMP password",
    urlHint: "The address you open AMP at, such as http://192.168.1.50:8080.",
    secretHint: "Use an AMP account without two-step sign-in that may only view instances.",
  },
  pterodactyl: {
    label: "Pterodactyl",
    userLabel: null,
    secretLabel: "API key",
    urlHint: "The address you open the panel at, such as https://panel.example.com.",
    secretHint: "An account API key (starts with ptlc_), made under Account, API credentials.",
  },
};

/** Where the app reaches the panel. Trailing slashes are dropped so paths can be appended. */
export const panelUrl = eventLink
  .refine((v) => v !== "", "Enter the panel's address.")
  .transform((v) => v.replace(/\/+$/, ""));

/** The host name or IP address players connect to, without a port; each server adds its own. */
export const hostAddress = z.string().trim().min(1, "Enter the address players connect to.").max(255)
  .refine((v) => /^[A-Za-z0-9.-]+$/.test(v) || /^[0-9A-Fa-f:]+$/.test(v), "Enter a host name or IP address only, without http:// or a port.");

/** The address a player types into a game: host plus the server's port. */
export function joinAddress(host: string, port: number | null): string {
  if (port === null) return host;
  return host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
}

/**
 * Whether a saved password or API key may be used again for a changed connection. It was entered for
 * one panel at one address, so it is only ever sent there: any other panel, address or account needs it typed again.
 */
export function keepsSavedSecret(
  saved: { panel: string; panel_url: string; panel_user: string },
  next: { panel: string; panelUrl: string; panelUser: string },
): boolean {
  const url = (v: string) => v.trim().replace(/\/+$/, "");
  return saved.panel === next.panel && url(saved.panel_url) === url(next.panelUrl) && saved.panel_user === next.panelUser.trim();
}
