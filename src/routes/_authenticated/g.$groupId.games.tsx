import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Empty, Field, numOrNull, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { deleteGame, saveGame, type Game } from "@/lib/games.functions";
import { pageHead } from "@/lib/head";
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
  const organizer = group.role === "organizer";
  const callDelete = useServerFn(deleteGame);
  const remove = useAction((id: string) => callDelete({ data: { groupId, id } }), { success: "Game removed." });

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Games library</h2>
        {organizer ? <GameDialog groupId={groupId} trigger={<Button><Plus className="h-4 w-4" aria-hidden /> Add game</Button>} /> : null}
      </div>
      <div className="mt-4">
        {games.length === 0 ? (
          <Empty title="No games yet">
            {organizer ? "Add the games your group plays. Events and polls pick from this library." : "Your organizer hasn't added any games yet."}
          </Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {games.map((g) => (
              <li key={g.id} className="flex flex-col rounded-lg border border-border bg-card p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold">{g.name}</h3>
                    <p className="label-mono mt-1">
                      {[g.genre, g.release_year, players(g), g.multiplayer_type, g.platform].filter(Boolean).join(" · ") || "No details"}
                    </p>
                  </div>
                  {organizer ? (
                    <div className="flex shrink-0 gap-1">
                      <GameDialog groupId={groupId} game={g} trigger={<Button variant="ghost" size="icon" aria-label={`Edit ${g.name}`}><Pencil className="h-4 w-4" /></Button>} />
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
                    </div>
                  ) : null}
                </div>
                {g.description ? <p className="mt-3 text-sm text-muted-foreground">{g.description}</p> : null}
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
  const call = useServerFn(saveGame);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), { success: game ? "Game updated." : "Game added.", onDone: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{game ? "Edit game" : "Add a game"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              groupId, ...(game ? { id: game.id } : {}), name: str(f.get("name")), description: str(f.get("description")),
              genre: str(f.get("genre")), releaseYear: numOrNull(f.get("releaseYear")), minPlayers: numOrNull(f.get("minPlayers")),
              maxPlayers: numOrNull(f.get("maxPlayers")), multiplayerType: str(f.get("multiplayerType")),
              platform: str(f.get("platform")), installNotes: str(f.get("installNotes")),
            });
          }}
        >
          <Field label="Name">
            <Input name="name" required maxLength={120} defaultValue={game?.name ?? ""} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Genre">
              <Input name="genre" maxLength={60} placeholder="FPS, RTS, Racing…" defaultValue={game?.genre ?? ""} />
            </Field>
            <Field label="Release year">
              <Input name="releaseYear" type="number" min={1970} max={2100} defaultValue={game?.release_year ?? ""} />
            </Field>
            <Field label="Minimum players">
              <Input name="minPlayers" type="number" min={1} max={999} defaultValue={game?.min_players ?? ""} />
            </Field>
            <Field label="Maximum players">
              <Input name="maxPlayers" type="number" min={1} max={999} defaultValue={game?.max_players ?? ""} />
            </Field>
            <Field label="Multiplayer type">
              <Input name="multiplayerType" maxLength={60} placeholder="LAN, Internet, Dedicated server" defaultValue={game?.multiplayer_type ?? ""} />
            </Field>
            <Field label="Platform">
              <Input name="platform" maxLength={60} placeholder="Windows, Linux…" defaultValue={game?.platform ?? ""} />
            </Field>
          </div>
          <Field label="Description">
            <Textarea name="description" rows={3} maxLength={2000} defaultValue={game?.description ?? ""} />
          </Field>
          <Field label="How to install" hint="Steps, patches and server details people need before the party.">
            <Textarea name="installNotes" rows={4} maxLength={4000} defaultValue={game?.install_notes ?? ""} />
          </Field>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : game ? "Save changes" : "Add game"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
