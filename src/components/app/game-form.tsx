import { Field } from "@/components/app/bits";
import { SuggestInput } from "@/components/app/suggest-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buyDownloadLink } from "@/lib/game-fields";
import { GENRES, MULTIPLAYER_TYPES, PLATFORMS } from "@/lib/game-lookup";

type GameValues = {
  name: string; genre: string; release_year: number | null; min_players: number | null; max_players: number | null;
  multiplayer_type: string; platform: string; description: string; install_notes: string; buy_download_url: string; needs_network: number;
};

export type GameForm = {
  name: string; genre: string; releaseYear: string; minPlayers: string; maxPlayers: string;
  multiplayerType: string; platform: string; description: string; installNotes: string; buyDownloadUrl: string; needsNetwork: boolean;
};

const numText = (n: number | null | undefined) => (n == null ? "" : String(n));
const toNum = (v: string) => (v.trim() ? Number(v) : null);

export function initialForm(game?: GameValues): GameForm {
  return {
    name: game?.name ?? "", genre: game?.genre ?? "", releaseYear: numText(game?.release_year),
    minPlayers: numText(game?.min_players), maxPlayers: numText(game?.max_players),
    multiplayerType: game?.multiplayer_type ?? "", platform: game?.platform ?? "",
    description: game?.description ?? "", installNotes: game?.install_notes ?? "",
    buyDownloadUrl: game?.buy_download_url ?? "", needsNetwork: game?.needs_network === 1,
  };
}

export const LINK_ERROR = "Enter a complete http:// or https:// buy or download link, without a username or password.";

/** The form as the server expects it, or null when the buy or download link is not a usable link. */
export function gameDetailsOf(form: GameForm) {
  const link = buyDownloadLink.safeParse(form.buyDownloadUrl);
  if (!link.success) return null;
  return {
    name: form.name, description: form.description, genre: form.genre,
    releaseYear: toNum(form.releaseYear), minPlayers: toNum(form.minPlayers), maxPlayers: toNum(form.maxPlayers),
    multiplayerType: form.multiplayerType, platform: form.platform, installNotes: form.installNotes,
    buyDownloadUrl: link.data, needsNetwork: form.needsNetwork,
  };
}

/** Every field of a game except its name, which the pages handle themselves. */
export function GameFields({ form, set, linkError, clearLinkError }: {
  form: GameForm; set: (patch: Partial<GameForm>) => void; linkError: string; clearLinkError: () => void;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Genre">
          <SuggestInput name="genre" maxLength={60} placeholder="FPS, RTS, Racing…" options={GENRES} value={form.genre} onChange={(genre) => set({ genre })} />
        </Field>
        <Field label="Release year">
          <Input name="releaseYear" type="number" min={1970} max={2100} value={form.releaseYear} onChange={(e) => set({ releaseYear: e.target.value })} />
        </Field>
        <Field label="Minimum players">
          <Input name="minPlayers" type="number" min={1} max={999} value={form.minPlayers} onChange={(e) => set({ minPlayers: e.target.value })} />
        </Field>
        <Field label="Maximum players">
          <Input name="maxPlayers" type="number" min={1} max={999} value={form.maxPlayers} onChange={(e) => set({ maxPlayers: e.target.value })} />
        </Field>
        <Field label="Multiplayer type">
          <SuggestInput name="multiplayerType" maxLength={60} placeholder="LAN, Internet, Dedicated server" options={MULTIPLAYER_TYPES} value={form.multiplayerType} onChange={(multiplayerType) => set({ multiplayerType })} />
        </Field>
        <Field label="Platform">
          <SuggestInput name="platform" maxLength={60} placeholder="Windows, Linux…" options={PLATFORMS} value={form.platform} onChange={(platform) => set({ platform })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea name="description" rows={3} maxLength={2000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field label="Buy or download link (optional)" hint="A complete http:// or https:// link to a store or download page.">
        <Input name="buyDownloadUrl" type="url" maxLength={2000} placeholder="https://store.steampowered.com/app/240/" value={form.buyDownloadUrl} aria-invalid={!!linkError} aria-describedby={linkError ? "game-link-error" : undefined} onChange={(e) => { set({ buyDownloadUrl: e.target.value }); clearLinkError(); }} />
      </Field>
      {linkError ? <p id="game-link-error" role="alert" className="text-sm text-destructive">{linkError}</p> : null}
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
