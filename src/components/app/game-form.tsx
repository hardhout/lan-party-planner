import { Field } from "@/components/app/bits";
import { SuggestInput } from "@/components/app/suggest-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buyDownloadLink, LINK_REQUIRED, linkMissing } from "@/lib/game-fields";
import { GENRES, genreTags, MAX_GENRES, MULTIPLAYER_TYPES, PLATFORMS, type Genre } from "@/lib/game-lookup";
import { cn } from "@/lib/utils";

type GameValues = {
  name: string; genre: string; release_year: number | null; min_players: number | null; max_players: number | null;
  multiplayer_type: string; platform: string; description: string; install_notes: string; buy_download_url: string; needs_network: number;
};

export type GameForm = {
  name: string; genres: Genre[]; releaseYear: string; minPlayers: string; maxPlayers: string;
  multiplayerType: string; platform: string; description: string; installNotes: string; buyDownloadUrl: string; needsNetwork: boolean;
};

const numText = (n: number | null | undefined) => (n == null ? "" : String(n));
const toNum = (v: string) => (v.trim() ? Number(v) : null);

export function initialForm(game?: GameValues): GameForm {
  return {
    name: game?.name ?? "", genres: genreTags(game?.genre ?? ""), releaseYear: numText(game?.release_year),
    minPlayers: numText(game?.min_players), maxPlayers: numText(game?.max_players),
    multiplayerType: game?.multiplayer_type ?? "", platform: game?.platform ?? "",
    description: game?.description ?? "", installNotes: game?.install_notes ?? "",
    buyDownloadUrl: game?.buy_download_url ?? "", needsNetwork: game?.needs_network === 1,
  };
}

const LINK_ERROR = "Enter a complete http:// or https:// buy or download link, without a username or password.";

/**
 * The form as the server expects it, or the reason it can't be saved yet.
 * `attachedFiles` is how many files belong to the game: with one, the link may stay empty.
 */
export function gameDetailsOf(form: GameForm, attachedFiles: number) {
  const link = buyDownloadLink.safeParse(form.buyDownloadUrl);
  if (!link.success) return { error: LINK_ERROR } as const;
  if (linkMissing(link.data, attachedFiles)) return { error: LINK_REQUIRED } as const;
  const maxPlayers = toNum(form.maxPlayers);
  if (maxPlayers === null) return { error: "Fill in the maximum number of players." } as const;
  return {
    details: {
      name: form.name, description: form.description, genre: form.genres.join(", "),
      releaseYear: toNum(form.releaseYear), minPlayers: toNum(form.minPlayers), maxPlayers,
      multiplayerType: form.multiplayerType, platform: form.platform, installNotes: form.installNotes,
      buyDownloadUrl: link.data, needsNetwork: form.needsNetwork,
    },
  } as const;
}

/** Every field of a game except its name and its files, which the pages handle themselves. */
export function GameFields({ form, set, error, clearError, linkOptional = false }: {
  form: GameForm; set: (patch: Partial<GameForm>) => void; error: string; clearError: () => void;
  /** True while a file is attached to the game, which then counts as its download. */
  linkOptional?: boolean;
}) {
  const full = form.genres.length >= MAX_GENRES;
  return (
    <>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Genres</legend>
        <div className="flex flex-wrap gap-1.5">
          {GENRES.map((g) => {
            const on = form.genres.includes(g);
            return (
              <button
                key={g} type="button" aria-pressed={on} disabled={!on && full}
                onClick={() => set({ genres: on ? form.genres.filter((x) => x !== g) : [...form.genres, g] })}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40",
                  on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/60 hover:text-foreground",
                )}
              >
                {g}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">Pick every genre that fits, up to {MAX_GENRES}.</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Minimum players">
          <Input name="minPlayers" type="number" min={1} max={999} value={form.minPlayers} onChange={(e) => set({ minPlayers: e.target.value })} />
        </Field>
        <Field label="Maximum players" hint="Events warn when more people come than this.">
          <Input name="maxPlayers" type="number" required min={1} max={9999} value={form.maxPlayers} onChange={(e) => { set({ maxPlayers: e.target.value }); clearError(); }} />
        </Field>
        <Field label="Release year">
          <Input name="releaseYear" type="number" min={1970} max={2100} value={form.releaseYear} onChange={(e) => set({ releaseYear: e.target.value })} />
        </Field>
        <Field label="Platform">
          <SuggestInput name="platform" maxLength={60} placeholder="Windows, Linux…" options={PLATFORMS} value={form.platform} onChange={(platform) => set({ platform })} />
        </Field>
        <Field label="Multiplayer type">
          <SuggestInput name="multiplayerType" maxLength={60} placeholder="LAN, Internet, Dedicated server" options={MULTIPLAYER_TYPES} value={form.multiplayerType} onChange={(multiplayerType) => set({ multiplayerType })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea name="description" rows={3} maxLength={2000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field
        label={linkOptional ? "Buy or download link (optional)" : "Buy or download link"}
        hint={linkOptional ? "Optional, because a file is attached to this game." : "A complete http:// or https:// link to a store or download page."}
      >
        <Input name="buyDownloadUrl" type="url" required={!linkOptional} maxLength={2000} placeholder="https://store.steampowered.com/app/240/" value={form.buyDownloadUrl} aria-invalid={!!error} aria-describedby={error ? "game-form-error" : undefined} onChange={(e) => { set({ buyDownloadUrl: e.target.value }); clearError(); }} />
      </Field>
      {error ? <p id="game-form-error" role="alert" className="text-sm text-destructive">{error}</p> : null}
      <label className="flex items-start gap-3 rounded-md border border-border p-3 text-sm">
        <Checkbox className="mt-0.5" checked={form.needsNetwork} onCheckedChange={(c) => set({ needsNetwork: c === true })} />
        <span>
          Needs LAN over internet
          <span className="block text-xs text-muted-foreground">Tick this for games that can't be played online without the group's network, set up under Servers.</span>
        </span>
      </label>
      <Field label="How to install" hint="Steps, patches and server details people need before the party.">
        <Textarea name="installNotes" rows={4} maxLength={4000} value={form.installNotes} onChange={(e) => set({ installNotes: e.target.value })} />
      </Field>
    </>
  );
}
