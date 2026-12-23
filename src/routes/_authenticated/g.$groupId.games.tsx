import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field } from "@/components/app/bits";
import { FileUploader } from "@/components/app/file-upload";
import { Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { GameFields, gameDetailsOf, initialForm, type GameForm } from "@/components/app/game-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { addGameFromLibrary, deleteGame, getGameInfo, saveGame, searchGameInfo, type Game } from "@/lib/games.functions";
import { pageHead } from "@/lib/head";
import { formatBytes } from "@/lib/file-fields";
import { genreTags } from "@/lib/game-lookup";
import type { LibraryGame } from "@/lib/game-library.server";
import { canRemove, contribution, filesWithGame, gameEdit } from "@/lib/permissions";
import { filesQuery, gameLibraryQuery, gamesQuery, groupQuery } from "@/lib/queries";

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
          <GameDialog groupId={groupId} trigger={<Button><Plus className="h-4 w-4" aria-hidden /> Add a game</Button>} />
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
                          const question = g.custom !== 1 || g.groups === 1
                            ? `Remove ${g.name} from the library?`
                            : `Remove ${g.name} from this group? Other groups keep it.`;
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
                    {g.custom ? <Badge variant="secondary">Custom game</Badge> : null}
                    {g.needs_network ? <Badge variant="outline" className="border-warn/60 text-warn">Needs LAN over internet</Badge> : null}
                  </div>
                ) : null}
                {g.description ? <p className="mt-3 text-sm text-muted-foreground">{g.description}</p> : null}
                {g.buy_download_url ? (
                  <a href={g.buy_download_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 self-start text-sm text-primary underline-offset-4 hover:underline">
                    <ExternalLink className="h-4 w-4" aria-hidden /> Buy or download
                  </a>
                ) : null}
                {g.files.some((f) => f.token) ? (
                  <ul className="mt-3 grid gap-1.5" aria-label={`Files for ${g.name}`}>
                    {g.files.filter((f) => f.token).map((f) => (
                      <li key={f.id} className="min-w-0">
                        <a href={`/f/${f.token}`} download={f.name} className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
                          <Download className="h-4 w-4 shrink-0" aria-hidden />
                          <span className="truncate" title={f.name}>Download {f.name}</span>
                          <span className="shrink-0 text-muted-foreground">({formatBytes(f.size)})</span>
                        </a>
                      </li>
                    ))}
                  </ul>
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

function GameDialog({ groupId, game, trigger }: { groupId: string; game?: Game; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{game ? "Edit game" : "Add a game"}</DialogTitle>
          {game?.custom && game.groups > 1 ? (
            <DialogDescription>Other groups have this game too: what you change shows there as well.</DialogDescription>
          ) : null}
        </DialogHeader>
        {open ? <GameFormBody groupId={groupId} {...(game ? { game } : {})} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GameFormBody({ groupId, game, onDone }: { groupId: string; game?: Game; onDone: () => void }) {
  const [form, setForm] = useState<GameForm>(() => initialForm(game));
  const [error, setError] = useState("");
  // A new game counts as custom unless it was filled in from Steam.
  const [custom, setCustom] = useState(game ? game.custom === 1 : true);
  const [fileIds, setFileIds] = useState<string[]>(() => game?.files.map((f) => f.id) ?? []);
  // A custom game that already exists in the app, picked from the suggestions under the name.
  const [existing, setExisting] = useState<LibraryGame | null>(null);
  const set = (patch: Partial<GameForm>) => setForm((f) => ({ ...f, ...patch }));
  const { data: games } = useSuspenseQuery(gamesQuery(groupId));

  // Lookup: runs while the name is being typed, until something is picked or "custom game" is chosen.
  const [lookup, setLookup] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(form.name.trim()), 350);
    return () => clearTimeout(t);
  }, [form.name]);
  const search = useServerFn(searchGameInfo);
  const steamDetails = useServerFn(getGameInfo);
  const searching = !game && lookup && term.length >= 2;
  const library = useQuery({ ...gameLibraryQuery(groupId), enabled: !game });
  const known = searching ? (library.data ?? []).filter((g) => g.name.toLowerCase().includes(term.toLowerCase())) : [];
  const here = searching ? games.find((g) => g.name.toLowerCase() === term.toLowerCase()) : undefined;
  const found = useQuery({
    queryKey: ["game-lookup", groupId, term],
    queryFn: () => search({ data: { groupId, term } }),
    enabled: searching,
    staleTime: 5 * 60_000,
  });
  const fill = useMutation({
    mutationFn: (appId: number) => steamDetails({ data: { groupId, appId } }).then((r) => ({ ...r, appId })),
    onSuccess: ({ info, appId }) => {
      if (!info) {
        toast.error("Steam didn't return details for this game. Fill in the form by hand.");
        return;
      }
      setLookup(false);
      setCustom(false);
      setFileIds([]);
      setForm((f) => ({
        ...f,
        name: info.name,
        genres: info.genre ? genreTags(info.genre) : f.genres,
        releaseYear: info.releaseYear ? String(info.releaseYear) : f.releaseYear,
        multiplayerType: info.multiplayerType || f.multiplayerType,
        platform: info.platform || f.platform,
        description: info.description || f.description,
        buyDownloadUrl: f.buyDownloadUrl || `https://store.steampowered.com/app/${appId}/`,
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

  if (existing) return <ReuseGame groupId={groupId} game={existing} onBack={() => setExisting(null)} onDone={onDone} />;

  const attached = custom ? fileIds.length : 0;
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const checked = gameDetailsOf(form, attached);
        if ("error" in checked) return setError(checked.error);
        setError("");
        save.mutate({ groupId, ...(game ? { id: game.id } : {}), custom, fileIds: custom ? fileIds : [], ...checked.details });
      }}
    >
      <div className="grid gap-2">
        <Field label="Name" {...(game ? {} : { hint: "Type a name to find it in the app or on Steam, or add it as a custom game." })}>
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
            {here ? <p className="px-2 pb-2 text-sm text-warn">This group already has {here.name}.</p> : null}
            {known.length > 0 ? (
              <>
                <p className="label-mono px-2 pb-1">Already in the app — pick one to add it as it is</p>
                <ul className="mb-2">
                  {known.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setExisting(g)}
                        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                      >
                        <span className="truncate">{g.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          Custom game{g.files.length > 0 ? ` · ${g.files.length} ${g.files.length === 1 ? "file" : "files"}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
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
                  None of these? Add “{term}” as a custom game
                </button>
              </li>
            </ul>
          </div>
        ) : null}
        {game ? null : (
          <p className="text-xs text-muted-foreground">
            {custom
              ? "Saved as a custom game (not from Steam). Other groups on this installation can add it too, so nobody types it in twice. Only you and the server admin can change it afterwards."
              : "Filled in from Steam."}
          </p>
        )}
      </div>
      <GameFields form={form} set={set} error={error} clearError={() => setError("")} linkOptional={attached > 0} />
      {custom ? (
        <GameFiles
          groupId={groupId} attached={game?.files ?? []} fileIds={fileIds}
          onChange={(ids) => {
            setFileIds(ids);
            setError("");
          }}
        />
      ) : null}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : game ? "Save changes" : "Add game"}
      </Button>
    </form>
  );
}

/** The files people download to play a custom game: tick ones the group already shares, or upload one here. */
function GameFiles({ groupId, attached, fileIds, onChange }: {
  groupId: string; attached: Game["files"]; fileIds: string[]; onChange: (ids: string[]) => void;
}) {
  const { user } = Route.useRouteContext();
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const files = useQuery(filesQuery(groupId));
  const [uploading, setUploading] = useState(false);
  const canUpload = contribution(group.role, group.permissions.files, user.id) === "apply";
  const listed = files.data?.items ?? [];
  // Files that belong to the game but that this group does not list stay ticked until someone unticks them.
  const elsewhere = attached.filter((f) => !f.in_group && !listed.some((x) => x.id === f.id));
  const options = [...listed.map((f) => ({ id: f.id, name: f.name, size: f.size, away: false })), ...elsewhere.map((f) => ({ ...f, away: true }))];
  return (
    <fieldset className="grid gap-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">Files to download</legend>
      <p className="text-xs text-muted-foreground">
        Tick the files people need for this game, such as its installer or a patch. They show on the game, and a game with a file needs no buy or download link.
      </p>
      {files.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {files.data && options.length === 0 ? <p className="text-sm text-muted-foreground">This group has no files yet.</p> : null}
      {options.length > 0 ? (
        <ul className="grid max-h-48 gap-1.5 overflow-y-auto">
          {options.map((f) => (
            <li key={f.id}>
              <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 text-sm">
                <Checkbox
                  checked={fileIds.includes(f.id)}
                  onCheckedChange={(c) => onChange(c === true ? [...fileIds, f.id] : fileIds.filter((x) => x !== f.id))}
                />
                <span className="truncate" title={f.name}>{f.name}</span>
                <span className="text-xs text-muted-foreground">{formatBytes(f.size)}{f.away ? " · not in this group" : ""}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {canUpload && files.data ? (
        uploading ? (
          <div className="rounded-md border border-border bg-surface/60 p-3">
            <FileUploader
              groupId={groupId} maxBytes={files.data.maxBytes} needsApproval={false}
              onUploaded={(f) => {
                if (f.id) onChange([...fileIds, f.id]);
                setUploading(false);
              }}
            />
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setUploading(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Upload a new file
          </Button>
        )
      ) : (
        <p className="text-xs text-muted-foreground">To attach a file that is not listed, share it on the Files page first.</p>
      )}
    </fieldset>
  );
}

/** Adds a custom game that already exists in the app to this group, with the files of it that are wanted here. */
function ReuseGame({ groupId, game, onBack, onDone }: { groupId: string; game: LibraryGame; onBack: () => void; onDone: () => void }) {
  const { user } = Route.useRouteContext();
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const gameOutcome = contribution(group.role, group.permissions.games, user.id);
  const withFiles = filesWithGame(gameOutcome, contribution(group.role, group.permissions.files, user.id));
  const missing = game.files.filter((f) => !f.in_group);
  const [fileIds, setFileIds] = useState<string[]>(() => (withFiles ? missing.map((f) => f.id) : []));
  const callAdd = useServerFn(addGameFromLibrary);
  const add = useAction(() => callAdd({ data: { groupId, gameId: game.id, fileIds } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : "Game added to this group."), onDone,
  });
  const players = game.min_players && game.max_players ? `${game.min_players}–${game.max_players} players` : game.max_players ? `up to ${game.max_players} players` : "";
  return (
    <div className="grid gap-4">
      <div className="rounded-md border border-border bg-surface/60 p-3">
        <p className="font-medium">{game.name}</p>
        <p className="label-mono mt-1">{["Custom game", game.genre, players].filter(Boolean).join(" · ")}</p>
        {game.description ? <p className="mt-2 text-sm text-muted-foreground">{game.description}</p> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        This game is already in the app, so it is added to this group as it is. Its details stay the same everywhere.
        {gameOutcome === "propose" ? " An organizer approves it before the group sees it." : ""}
      </p>
      {game.files.length > 0 ? (
        <fieldset className="grid gap-2 rounded-md border border-border p-3">
          <legend className="px-1 text-sm font-medium">Files that belong to this game</legend>
          {withFiles ? (
            <p className="text-xs text-muted-foreground">Ticked files are added to this group's Files too. Nothing is stored twice.</p>
          ) : (
            <p className="text-xs text-muted-foreground">Only people who may add files to this group can bring these along.</p>
          )}
          <ul className="grid gap-1.5">
            {game.files.map((f) => (
              <li key={f.id}>
                <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 text-sm">
                  <Checkbox
                    disabled={f.in_group === 1 || !withFiles}
                    checked={f.in_group === 1 || fileIds.includes(f.id)}
                    onCheckedChange={(c) => setFileIds((ids) => (c === true ? [...ids, f.id] : ids.filter((x) => x !== f.id)))}
                  />
                  <span className="truncate" title={f.name}>{f.name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(f.size)}{f.in_group ? " · already in this group" : ""}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onBack}>Back</Button>
        <Button type="button" disabled={add.isPending} onClick={() => add.mutate(undefined)}>
          {add.isPending ? "Adding…" : "Add to this group"}
        </Button>
      </div>
    </div>
  );
}
