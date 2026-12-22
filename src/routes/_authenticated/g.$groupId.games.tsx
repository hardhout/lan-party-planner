import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field } from "@/components/app/bits";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { SuggestInput } from "@/components/app/suggest-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { GENRES, MULTIPLAYER_TYPES, PLATFORMS } from "@/lib/game-lookup";
import { buyDownloadLink } from "@/lib/game-fields";
import { deleteGame, getGameInfo, saveGame, searchGameInfo, type Game } from "@/lib/games.functions";
import { pageHead } from "@/lib/head";
import { canRemove, contribution } from "@/lib/permissions";
import { gamesQuery, groupQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/games")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(gamesQuery(params.groupId)),
  head: () => pageHead("Games library", "Your group's permanent collection of games, with install notes."),
  errorComponent: () => <Empty title="Games could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Games,
});

function Games() {
  const { groupId } = Route.useParams();
  const { data: games } = useSuspenseQuery(gamesQuery(groupId));
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const { user } = Route.useRouteContext();
  const mode = group.permissions.games;
  const canAdd = contribution(group.role, mode, user.id) !== "refuse";
  const callDelete = useServerFn(deleteGame);
  const remove = useAction((id: string) => callDelete({ data: { groupId, id } }), { success: "Game removed." });

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Games library</h2>
        {canAdd ? <GameDialog groupId={groupId} trigger={<Button><Plus className="h-4 w-4" aria-hidden /> Add game</Button>} /> : null}
      </div>
      <div className="mt-4">
        <Proposals groupId={groupId} area="games" />
        {games.length === 0 ? (
          <Empty title="No games yet">
            {canAdd ? "Add the games your group plays. Events and polls pick from this library." : "Your organizer hasn't added any games yet."}
          </Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {games.map((g) => (
              <li key={g.id} id={`game-${g.id}`} className="flex scroll-mt-6 flex-col rounded-lg border border-border bg-card p-4 target:border-primary">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold">{g.name}</h3>
                    <p className="label-mono mt-1">
                      {[g.genre, g.release_year, players(g), g.multiplayer_type, g.platform].filter(Boolean).join(" · ") || "No details"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {contribution(group.role, mode, user.id, g.created_by) !== "refuse" ? (
                      <GameDialog groupId={groupId} game={g} trigger={<Button variant="ghost" size="icon" aria-label={`Edit ${g.name}`}><Pencil className="h-4 w-4" /></Button>} />
                    ) : null}
                    {canRemove(group.role, mode, user.id, g.created_by) ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${g.name}`}
                        onClick={() => {
                          if (window.confirm(`Remove ${g.name} from the library?`)) remove.mutate(g.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                {g.needs_network ? <Badge variant="outline" className="mt-3 self-start border-warn/60 text-warn">Needs LAN over internet</Badge> : null}
                {g.description ? <p className="mt-3 text-sm text-muted-foreground">{g.description}</p> : null}
                {g.buy_download_url ? (
                  <a href={g.buy_download_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 self-start text-sm text-primary underline-offset-4 hover:underline">
                    <ExternalLink className="h-4 w-4" aria-hidden /> Buy or download
                  </a>
                ) : null}
                {g.install_notes ? (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-primary">How to install</summary>
                    <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{g.install_notes}</p>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function players(g: Game): string {
  if (g.min_players && g.max_players) return `${g.min_players}–${g.max_players} players`;
  if (g.max_players) return `up to ${g.max_players} players`;
  if (g.min_players) return `${g.min_players}+ players`;
  return "";
}

type GameForm = {
  name: string; genre: string; releaseYear: string; minPlayers: string; maxPlayers: string;
  multiplayerType: string; platform: string; description: string; installNotes: string; buyDownloadUrl: string; needsNetwork: boolean;
};

const numText = (n: number | null | undefined) => (n == null ? "" : String(n));
const toNum = (v: string) => (v.trim() ? Number(v) : null);

function initialForm(game?: Game): GameForm {
  return {
    name: game?.name ?? "", genre: game?.genre ?? "", releaseYear: numText(game?.release_year),
    minPlayers: numText(game?.min_players), maxPlayers: numText(game?.max_players),
    multiplayerType: game?.multiplayer_type ?? "", platform: game?.platform ?? "",
    description: game?.description ?? "", installNotes: game?.install_notes ?? "",
    buyDownloadUrl: game?.buy_download_url ?? "", needsNetwork: game?.needs_network === 1,
  };
}

function GameDialog({ groupId, game, trigger }: { groupId: string; game?: Game; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{game ? "Edit game" : "Add a game"}</DialogTitle>
        </DialogHeader>
        {open ? <GameFormBody groupId={groupId} {...(game ? { game } : {})} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GameFormBody({ groupId, game, onDone }: { groupId: string; game?: Game; onDone: () => void }) {
  const [form, setForm] = useState<GameForm>(() => initialForm(game));
  const [linkError, setLinkError] = useState("");
  const set = (patch: Partial<GameForm>) => setForm((f) => ({ ...f, ...patch }));

  // Steam lookup: runs while the name is being typed, until a match is picked or "custom game" is chosen.
  const [lookup, setLookup] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(form.name.trim()), 350);
    return () => clearTimeout(t);
  }, [form.name]);
  const search = useServerFn(searchGameInfo);
  const details = useServerFn(getGameInfo);
  const searching = lookup && term.length >= 2;
  const found = useQuery({
    queryKey: ["game-lookup", groupId, term],
    queryFn: () => search({ data: { groupId, term } }),
    enabled: searching,
    staleTime: 5 * 60_000,
  });
  const fill = useMutation({
    mutationFn: (appId: number) => details({ data: { groupId, appId } }),
    onSuccess: ({ info }) => {
      if (!info) {
        toast.error("Steam didn't return details for this game. Fill in the form by hand.");
        return;
      }
      setLookup(false);
      setForm((f) => ({
        ...f,
        name: info.name,
        genre: info.genre || f.genre,
        releaseYear: info.releaseYear ? String(info.releaseYear) : f.releaseYear,
        multiplayerType: info.multiplayerType || f.multiplayerType,
        platform: info.platform || f.platform,
        description: info.description || f.description,
      }));
      toast.success("Filled in from Steam. Steam doesn't list player counts, so add those yourself.");
    },
    onError: () => toast.error("Steam can't be reached right now. Fill in the form by hand."),
  });

  const call = useServerFn(saveGame);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : game ? "Game updated." : "Game added."), onDone,
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const link = buyDownloadLink.safeParse(form.buyDownloadUrl);
        if (!link.success) {
          setLinkError("Enter a complete http:// or https:// buy or download link, without a username or password.");
          return;
        }
        setLinkError("");
        save.mutate({
          groupId, ...(game ? { id: game.id } : {}), name: form.name, description: form.description, genre: form.genre,
          releaseYear: toNum(form.releaseYear), minPlayers: toNum(form.minPlayers), maxPlayers: toNum(form.maxPlayers),
          multiplayerType: form.multiplayerType, platform: form.platform, installNotes: form.installNotes, buyDownloadUrl: link.data, needsNetwork: form.needsNetwork,
        });
      }}
    >
      <div className="grid gap-2">
        <Field label="Name" hint="Type a name to look it up on Steam, or add it as a custom game.">
          <Input
            name="name"
            required
            maxLength={120}
            autoComplete="off"
            value={form.name}
            onChange={(e) => {
              set({ name: e.target.value });
              setLookup(true);
            }}
          />
        </Field>
        {searching ? (
          <div className="rounded-md border border-border bg-surface/60 p-2" aria-live="polite">
            <p className="label-mono px-2 pb-1">
              {found.isPending
                ? "Searching Steam…"
                : !found.data?.ok
                  ? "Steam can't be reached right now"
                  : found.data.matches.length === 0
                    ? "Not found on Steam"
                    : "Found on Steam — pick one to fill in the form"}
            </p>
            <ul>
              {(found.data?.matches ?? []).map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={fill.isPending}
                    onClick={() => fill.mutate(m.id)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground disabled:opacity-60"
                  >
                    <span className="truncate">{m.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{m.platform}</span>
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => setLookup(false)}
                  className="w-full rounded-sm px-2 py-1.5 text-left text-sm text-primary hover:bg-accent hover:text-accent-foreground"
                >
                  Not on Steam? Add “{term}” as a custom game
                </button>
              </li>
            </ul>
          </div>
        ) : null}
      </div>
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
        <Input name="buyDownloadUrl" type="url" maxLength={2000} placeholder="https://store.steampowered.com/app/240/" value={form.buyDownloadUrl} aria-invalid={!!linkError} aria-describedby={linkError ? "game-link-error" : undefined} onChange={(e) => { set({ buyDownloadUrl: e.target.value }); setLinkError(""); }} />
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
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : game ? "Save changes" : "Add game"}
      </Button>
    </form>
  );
}
