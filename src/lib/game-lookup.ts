// Pick-list suggestions for the game form, and the mapping from a Steam store entry to form fields.
// Client-safe: no server imports.

export const GENRES = [
  "Action", "Adventure", "Battle royale", "Card game", "Casual", "Co-op", "Fighting", "FPS", "Indie", "MMO", "MOBA",
  "Party game", "Platformer", "Puzzle", "Racing", "RPG", "RTS", "Sandbox", "Simulation", "Sports", "Strategy",
  "Survival", "Tower defense", "Turn-based strategy",
] as const;
export type Genre = (typeof GENRES)[number];
export const MAX_GENRES = 6;
const GENRE_ALIASES: Record<string, Genre> = { "massively multiplayer": "MMO" };

/** The genres of the list named in a piece of text ("FPS, Co-op"), in the order given and each once. */
export function genreTags(text: string): Genre[] {
  const out: Genre[] = [];
  for (const part of text.split(",")) {
    const word = part.trim().toLowerCase();
    const tag = GENRE_ALIASES[word] ?? GENRES.find((g) => g.toLowerCase() === word);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_GENRES);
}

export const MULTIPLAYER_TYPES = [
  "LAN", "Internet", "LAN, Internet", "Dedicated server", "Peer-to-peer", "Split screen", "Co-op",
] as const;

export const PLATFORMS = [
  "Windows", "Windows, Linux", "Windows, macOS, Linux", "Linux", "macOS", "Browser", "Console", "DOS",
] as const;

export type GameInfo = {
  name: string; description: string; genre: string; releaseYear: number | null;
  multiplayerType: string; platform: string;
};

export type GameMatch = { id: number; name: string; platform: string };

export type SteamApp = {
  name: string;
  short_description?: string | undefined;
  genres?: { description: string }[] | undefined;
  categories?: { description: string }[] | undefined;
  release_date?: { date?: string | undefined } | undefined;
  platforms?: SteamPlatforms | undefined;
};
export type SteamPlatforms = { windows?: boolean | undefined; mac?: boolean | undefined; linux?: boolean | undefined };

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', "#39": "'", apos: "'", lt: "<", gt: ">", nbsp: " " };

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|quot|#39|apos|lt|gt|nbsp);/g, (m, k: string) => ENTITIES[k] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

export function steamPlatforms(p: SteamPlatforms | undefined): string {
  return [p?.windows ? "Windows" : "", p?.mac ? "macOS" : "", p?.linux ? "Linux" : ""].filter(Boolean).join(", ");
}

/** Steam lists how a game is played as store categories; player counts are not published at all. */
export function steamMultiplayer(categories: { description: string }[] | undefined): string {
  const names = (categories ?? []).map((c) => c.description);
  const has = (re: RegExp) => names.some((n) => re.test(n));
  return [
    has(/\bLAN\b/) ? "LAN" : "",
    has(/\bOnline\b/) ? "Internet" : "",
    has(/Split Screen/i) ? "Split screen" : "",
  ].filter(Boolean).join(", ");
}

export function fromSteam(app: SteamApp): GameInfo {
  const year = /\b(19|20)\d{2}\b/.exec(app.release_date?.date ?? "")?.[0];
  return {
    name: app.name.trim().slice(0, 120),
    description: plain(app.short_description ?? "").slice(0, 2000),
    genre: genreTags((app.genres ?? []).map((g) => g.description).join(",")).join(", "),
    releaseYear: year ? Number(year) : null,
    multiplayerType: steamMultiplayer(app.categories),
    platform: steamPlatforms(app.platforms),
  };
}
