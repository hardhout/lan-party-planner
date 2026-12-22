import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Library, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field } from "@/components/app/bits";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { GameFields, gameDetailsOf, initialForm, LINK_ERROR, type GameForm } from "@/components/app/game-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { addGameFromLibrary, deleteGame, getGameInfo, saveGame, searchGameInfo, type Game } from "@/lib/games.functions";
import { pageHead } from "@/lib/head";
import { canRemove, contribution, gameEdit } from "@/lib/permissions";
import { gameLibraryQuery, gamesQuery, groupQuery } from "@/lib/queries";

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
  const remove = useAction((id: string) => callDelete({ data: { groupId, id } }), {
    success: (r) => (r.deleted ? "Game removed." : "Game removed from this group."),
  });
  const who = { id: user.id, isAdmin: user.isAdmin, role: group.role };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Games library</h2>
        {canAdd ? (
          <div className="flex flex-wrap gap-2">
            <LibraryDialog groupId={groupId} needsApproval={group.role !== "organizer" && mode === "review"} />
            <GameDialog groupId={groupId} trigger={<Button><Plus className="h-4 w-4" aria-hidden /> Add game</Button>} />
          </div>
        ) : null}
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
                    {gameEdit({ custom: g.custom === 1, createdBy: g.created_by }, who, mode) !== "refuse" ? (
                      <GameDialog groupId={groupId} game={g} trigger={<Button variant="ghost" size="icon" aria-label={`Edit ${g.name}`}><Pencil className="h-4 w-4" /></Button>} />
                    ) : null}
                    {canRemove(group.role, mode, user.id, g.added_by) ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${g.name}`}
                        onClick={() => {
                          const question = g.custom !== 1
                            ? `Remove ${g.name} from the library?`
                            : g.groups > 1
                              ? `Remove ${g.name} from this group? Other groups keep it.`
                              : `Remove ${g.name}? No other group has it, so it is also deleted from the shared library.`;
                          if (window.confirm(question)) remove.mutate(g.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                {g.custom || g.needs_network ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {g.custom ? <Badge variant="secondary">Custom game · shared</Badge> : null}
                    {g.needs_network ? <Badge variant="outline" className="border-warn/60 text-warn">Needs LAN over internet</Badge> : null}
                  </div>
                ) : null}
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

/** Picks a custom game another group already added and lists it here too, with the same details. */
function LibraryDialog({ groupId, needsApproval }: { groupId: string; needsApproval: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const library = useQuery({ ...gameLibraryQuery(groupId), enabled: open });
  const callAdd = useServerFn(addGameFromLibrary);
  const add = useAction((gameId: string) => callAdd({ data: { groupId, gameId } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : "Game added to this group."),
  });
  const words = search.trim().toLowerCase();
  const items = library.data ?? [];
  const shown = words ? items.filter((g) => `${g.name} ${g.genre} ${g.description}`.toLowerCase().includes(words)) : items;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline"><Library className="h-4 w-4" aria-hidden /> Add from library</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a shared custom game</DialogTitle>
          <DialogDescription>
            Custom games other groups on this installation already added. Adding one lists it here too, with the same details.
            {needsApproval ? " An organizer approves it before the group sees it." : ""}
          </DialogDescription>
        </DialogHeader>
        {library.isPending ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">There is no shared custom game that this group does not already have.</p>
        ) : (
          <>
            <Input type="search" aria-label="Search the shared games" placeholder="Search by name, genre or description" value={search} onChange={(e) => setSearch(e.target.value)} />
            {shown.length === 0 ? <p className="text-sm text-muted-foreground">No game matches that search.</p> : null}
            <ul className="grid max-h-[50vh] gap-2 overflow-y-auto">
              {shown.map((g) => (
                <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={g.name}>{g.name}</p>
                    {g.genre ? <p className="label-mono mt-0.5">{g.genre}</p> : null}
                    {g.description ? <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{g.description}</p> : null}
                  </div>
                  <Button size="sm" disabled={add.isPending} onClick={() => add.mutate(g.id)}>
                    <Plus className="h-4 w-4" aria-hidden /> Add<span className="sr-only"> {g.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function GameDialog({ groupId, game, trigger }: { groupId: string; game?: Game; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{game ? "Edit game" : "Add a game"}</DialogTitle>
          {game?.custom ? (
            <DialogDescription>This is a shared custom game: what you change shows in every group that has it.</DialogDescription>
          ) : null}
        </DialogHeader>
        {open ? <GameFormBody groupId={groupId} {...(game ? { game } : {})} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GameFormBody({ groupId, game, onDone }: { groupId: string; game?: Game; onDone: () => void }) {
  const [form, setForm] = useState<GameForm>(() => initialForm(game));
  const [linkError, setLinkError] = useState("");
  // A new game counts as custom unless it was filled in from Steam.
  const [custom, setCustom] = useState(true);
  const set = (patch: Partial<GameForm>) => setForm((f) => ({ ...f, ...patch }));

  // Steam lookup: runs while the name is being typed, until a match is picked or "custom game" is chosen.
  const [lookup, setLookup] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(form.name.trim()), 350);
    return () => clearTimeout(t);
  }, [form.name]);
  const search = useServerFn(searchGameInfo);
  const steamDetails = useServerFn(getGameInfo);
  const searching = lookup && term.length >= 2;
  const found = useQuery({
    queryKey: ["game-lookup", groupId, term],
    queryFn: () => search({ data: { groupId, term } }),
    enabled: searching,
    staleTime: 5 * 60_000,
  });
  const fill = useMutation({
    mutationFn: (appId: number) => steamDetails({ data: { groupId, appId } }),
    onSuccess: ({ info }) => {
      if (!info) {
        toast.error("Steam didn't return details for this game. Fill in the form by hand.");
        return;
      }
      setLookup(false);
      setCustom(false);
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
        const details = gameDetailsOf(form);
        if (!details) return setLinkError(LINK_ERROR);
        setLinkError("");
        save.mutate({ groupId, ...(game ? { id: game.id } : { custom }), ...details });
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
                  onClick={() => {
                    setLookup(false);
                    setCustom(true);
                  }}
                  className="w-full rounded-sm px-2 py-1.5 text-left text-sm text-primary hover:bg-accent hover:text-accent-foreground"
                >
                  Not on Steam? Add “{term}” as a custom game
                </button>
              </li>
            </ul>
          </div>
        ) : null}
      </div>
      <GameFields form={form} set={set} linkError={linkError} clearLinkError={() => setLinkError("")} />
      {game ? null : (
        <label className="flex items-start gap-3 rounded-md border border-border p-3 text-sm">
          <Checkbox className="mt-0.5" checked={custom} onCheckedChange={(c) => setCustom(c === true)} />
          <span>
            Custom game (not from Steam)
            <span className="block text-xs text-muted-foreground">
              Custom games are shared: people who may add games in other groups on this installation can see this game and add it to their group. Afterwards only you and the server admin can change it.
            </span>
          </span>
        </label>
      )}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : game ? "Save changes" : "Add game"}
      </Button>
    </form>
  );
}
