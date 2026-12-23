import { AdminError, AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Field } from "@/components/app/bits";
import { GameFields, gameDetailsOf, initialForm, type GameForm } from "@/components/app/game-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { deleteLibraryGame, type getAdmin, saveLibraryGame, setGameCustom } from "@/lib/admin.functions";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin/games")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Games", "Manage the installation’s shared custom games library."),
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
  component: AdminPage,
});

function AdminPage() {
  const { data } = useSuspenseQuery(adminQuery);
  const callCustom = useServerFn(setGameCustom);
  const markCustom = useAction((d: { id: string; custom: boolean }) => callCustom({ data: d }), {
    success: (r) => (r.custom ? "Marked as a custom game. Other groups can now add it." : "No longer a custom game."),
  });
  const callDeleteGame = useServerFn(deleteLibraryGame);
  const deleteGame = useAction((id: string) => callDeleteGame({ data: { id } }), { success: "Game deleted." });
  return (
    <section className="min-w-0">
      <h2 className="text-2xl font-semibold">Games</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every game on this installation. A custom game (one that is not from Steam) is stored once and shared: it is
        offered to other groups when they add a game by that name, and only you and whoever added it can change its
        details. Games that are not custom stay with their own group.
      </p>
      {data.games.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No games have been added yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card" aria-label="All games">
          {data.games.map((g) => (
            <li key={g.id} className="grid items-center gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium" title={g.name}>{g.name}</span>
                  {g.custom ? <Badge variant="secondary" className="shrink-0">Custom</Badge> : null}
                </div>
                <p className="truncate text-muted-foreground">
                  {g.by ? `Added by ${g.by} · ` : ""}{g.groups ? `In: ${g.groups}` : "In no group"}
                </p>
                {g.files ? <p className="truncate text-muted-foreground" title={g.files}>Files: {g.files}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                {g.custom ? (
                  <>
                    {g.group_count <= 1 ? (
                      <Button size="sm" variant="ghost" disabled={markCustom.isPending} onClick={() => markCustom.mutate({ id: g.id, custom: false })}>
                        Not custom<span className="sr-only"> {g.name}</span>
                      </Button>
                    ) : null}
                    <EditGame game={g} />
                    <Button
                      variant="ghost" size="icon" aria-label={`Delete ${g.name}`} disabled={deleteGame.isPending}
                      onClick={() => {
                        if (window.confirm(`Delete ${g.name} for every group? Events and servers that use it lose the game.`)) deleteGame.mutate(g.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" disabled={markCustom.isPending} onClick={() => markCustom.mutate({ id: g.id, custom: true })}>
                    Mark as custom<span className="sr-only"> {g.name}</span>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

    </section>
  );
}

type AdminGame = Awaited<ReturnType<typeof getAdmin>>["games"][number];

/** The admin changes a shared custom game for every group that lists it. */
function EditGame({ game }: { game: AdminGame }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit ${game.name}`}><Pencil className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit custom game</DialogTitle>
          <DialogDescription>What you change shows in every group that has this game.</DialogDescription>
        </DialogHeader>
        {open ? <EditGameForm game={game} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function EditGameForm({ game, onDone }: { game: AdminGame; onDone: () => void }) {
  const [form, setForm] = useState<GameForm>(() => initialForm(game));
  const [error, setError] = useState("");
  const set = (patch: Partial<GameForm>) => setForm((f) => ({ ...f, ...patch }));
  const call = useServerFn(saveLibraryGame);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), { success: "Game updated.", onDone });
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const checked = gameDetailsOf(form, game.file_count);
        if ("error" in checked) return setError(checked.error);
        setError("");
        save.mutate({ id: game.id, ...checked.details });
      }}
    >
      <Field label="Name">
        <Input name="name" required maxLength={120} autoComplete="off" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <GameFields form={form} set={set} error={error} clearError={() => setError("")} linkOptional={game.file_count > 0} />
      <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}

