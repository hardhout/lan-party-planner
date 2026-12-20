// Optional game lookup against the public Steam store (no account or key needed).
// The install must keep working without internet, so every failure here is soft.
import { z } from "zod";
import { fromSteam, steamPlatforms, type GameInfo, type GameMatch } from "./game-lookup";

const STORE = "https://store.steampowered.com/api";

const platforms = z.object({ windows: z.boolean().optional(), mac: z.boolean().optional(), linux: z.boolean().optional() });
const searchShape = z.object({
  items: z.array(z.object({ id: z.number().int(), name: z.string(), platforms: platforms.optional() })),
});
const appShape = z.object({
  name: z.string(),
  short_description: z.string().optional(),
  genres: z.array(z.object({ description: z.string() })).optional(),
  categories: z.array(z.object({ description: z.string() })).optional(),
  release_date: z.object({ date: z.string().optional() }).optional(),
  platforms: platforms.optional(),
});

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  return res.json();
}

export async function searchSteam(term: string): Promise<GameMatch[]> {
  const raw = await getJson(`${STORE}/storesearch/?term=${encodeURIComponent(term)}&l=english&cc=US`);
  return searchShape.parse(raw).items.slice(0, 8).map((i) => ({ id: i.id, name: i.name, platform: steamPlatforms(i.platforms) }));
}

export async function steamGame(appId: number): Promise<GameInfo | null> {
  const raw = await getJson(`${STORE}/appdetails?appids=${appId}&l=english&cc=US`);
  const entry = z.record(z.string(), z.object({ success: z.boolean(), data: z.unknown().optional() })).parse(raw)[String(appId)];
  if (!entry?.success) return null;
  return fromSteam(appShape.parse(entry.data));
}
