// What group members may add themselves, as set per group by its organizers. Pure and covered by tests.

export const AREAS = ["polls", "games", "servers", "files", "invites"] as const;
export type Area = (typeof AREAS)[number];

/** "off": organizers only. "review": members may, but an organizer approves first. "open": members may, straight away. */
export const MODES = ["off", "review", "open"] as const;
export type Mode = (typeof MODES)[number];
export type Permissions = Record<Area, Mode>;
export type GroupRole = "organizer" | "member";

export const areaLabel: Record<Area, string> = { polls: "Polls", games: "Games", servers: "Servers", files: "Files", invites: "Invitations" };
export const areaHint: Record<Area, string> = {
  polls: "Start a poll for the group.",
  games: "Add games to the library.",
  servers: "Add their own game servers by address.",
  files: "Upload files for the group. Anyone with a file's link can download it, so nothing private or sensitive, and nothing carrying viruses or other malware.",
  invites: "Invite new people by email.",
};
export const modeLabel: Record<Mode, string> = {
  off: "Organizers only",
  review: "Members, after approval",
  open: "Members, straight away",
};

export const asMode = (value: unknown): Mode => (MODES as readonly unknown[]).includes(value) ? (value as Mode) : "off";

export type Outcome = "apply" | "propose" | "refuse";

/**
 * What happens when someone adds something (no `ownerId`) or changes something `ownerId` added.
 * Organizers always save directly. Members may only touch their own additions, and whether that
 * is saved at once or waits for an organizer follows the group's setting.
 */
export function contribution(role: GroupRole, mode: Mode, userId: string, ownerId?: string | null): Outcome {
  if (role === "organizer") return "apply";
  if (mode === "off") return "refuse";
  if (ownerId !== undefined && ownerId !== userId) return "refuse";
  return mode === "review" ? "propose" : "apply";
}

/** Members can remove only what they added, and only where nothing needs approval. */
export function canRemove(role: GroupRole, mode: Mode, userId: string, ownerId: string | null): boolean {
  return role === "organizer" || (mode === "open" && ownerId === userId);
}

/**
 * What happens when someone changes a game's details. A custom game is shared by every group that lists it,
 * so only whoever added it and the installation admin may change it; other games follow the group's rules.
 */
export function gameEdit(
  game: { custom: boolean; createdBy: string | null },
  who: { id: string; isAdmin: boolean; role: GroupRole },
  mode: Mode,
): Outcome {
  if (!game.custom) return contribution(who.role, mode, who.id, game.createdBy);
  if (who.isAdmin) return "apply";
  if (game.createdBy !== who.id) return "refuse";
  return contribution(who.role, mode, who.id, game.createdBy);
}

/**
 * Whether files that belong to a shared custom game may come along when someone adds that game to their group.
 * They do when that person may add files here straight away, or when an organizer approves both anyway.
 */
export function filesWithGame(game: Outcome, files: Outcome): boolean {
  return game !== "refuse" && (files === "apply" || (game === "propose" && files === "propose"));
}
