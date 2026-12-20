import { z } from "zod";
import { eventLink } from "./event-fields";

/** Set by hand by an organizer; the app does not contact the server itself. */
export const SERVER_STATUSES = ["online", "offline", "maintenance"] as const;
export type ServerStatus = (typeof SERVER_STATUSES)[number];
export const statusLabel: Record<ServerStatus, string> = { online: "Online", offline: "Offline", maintenance: "Maintenance" };

/** "internet": anyone can connect. "network": only through the group's LAN-over-internet network. */
export const SERVER_REACH = ["internet", "network"] as const;
export type ServerReach = (typeof SERVER_REACH)[number];

export const ACCESS_STATUSES = ["pending", "approved", "declined"] as const;
export type AccessStatus = (typeof ACCESS_STATUSES)[number];

/** Host name or IP address, optionally with a port. No spaces, so it can be pasted into a game as it is. */
export const serverAddress = z.string().trim().min(1, "Enter the server's address.").max(255)
  .refine((v) => !/[\s\u0000-\u001f]/.test(v), "An address can't contain spaces.");

export const networkLink = eventLink;

/** A member can ask once; a new request is possible only after an organizer declined the last one. */
export function canRequestAccess(networkConfigured: boolean, current: AccessStatus | null): boolean {
  return networkConfigured && (current === null || current === "declined");
}

/** True when a game is marked as needing the group's network, or a server can only be reached through it. */
export function needsNetwork(games: { needs_network: number }[], servers: { reach: string }[]): boolean {
  return games.some((g) => g.needs_network === 1) || servers.some((s) => s.reach === "network");
}
