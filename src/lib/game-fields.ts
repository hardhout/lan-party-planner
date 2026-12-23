// What a game's form accepts. Pure and covered by tests.
import { z } from "zod";
import { GENRES, MAX_GENRES, genreTags } from "./game-lookup";

/** A store or download page; executable URLs and embedded credentials are not allowed. Empty is checked by `linkMissing`. */
export const buyDownloadLink = z.string().trim().max(2000).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}, "Enter a complete http:// or https:// buy or download link.");

/** Several genres picked from the list, kept as "FPS, Co-op". Text saved before genres were a list is read the same way. */
export const genreList = z.preprocess(
  (value) => (typeof value === "string" ? genreTags(value) : value),
  z.array(z.enum(GENRES)).max(MAX_GENRES),
).transform((tags) => [...new Set(tags)].join(", "));

/** Every game says how many people can play it at once. */
export const maxPlayers = z.number().int().min(1).max(9999);

export const LINK_REQUIRED = "Add a buy or download link, or attach a file people can download.";
/** A game needs somewhere to get it: a link, or for a custom game a file attached to it. */
export const linkMissing = (buyDownloadUrl: string, attachedFiles: number): boolean => !buyDownloadUrl.trim() && attachedFiles === 0;

/**
 * How many people may show up (Going and Maybe together) when that is more than a game can take, else null.
 * Games saved before the maximum was required have none and never warn.
 */
export function tooManyPlayers(max: number | null, going: number, maybe: number): number | null {
  const people = going + maybe;
  return max !== null && max > 0 && people > max ? people : null;
}
