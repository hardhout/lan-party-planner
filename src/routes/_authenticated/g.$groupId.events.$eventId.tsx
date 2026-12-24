import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ChevronLeft, HelpCircle, Mail, MapPin, Network, Pencil, Plus, Trash2, X, TriangleAlert } from "lucide-react";
import { tooManyPlayers } from "@/lib/game-fields";
import { EventActions } from "@/components/app/event-actions";
import { JoinLink } from "@/components/app/join-link";
import { joinLinkEndsAt } from "@/lib/join-links";
import { LinkedText } from "@/components/app/linked-text";
import { Empty, When } from "@/components/app/bits";
import { EventDialog } from "@/components/app/event-form";
import { PollDialog } from "@/components/app/poll-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { deleteEvent, emailEvent, setEventGames, setRsvp } from "@/lib/events.functions";
import { pageHead } from "@/lib/head";
import { needsNetwork, statusLabel, type ServerStatus } from "@/lib/server-fields";
import { eventQuery, gamesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/events/$eventId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(eventQuery(params.eventId)),
  head: ({ loaderData }) => pageHead(loaderData?.event.title ?? "Event", "Who's coming, which games are planned and what is still undecided."),
  errorComponent: () => <Empty title="This event could not be opened" />,
  notFoundComponent: () => <Empty title="Event not found" />,
  component: EventPage,
});

type Status = "yes" | "maybe" | "no";
const answers: { status: Status; label: string; icon: typeof Check }[] = [
  { status: "yes", label: "I'm coming", icon: Check },
  { status: "maybe", label: "Maybe", icon: HelpCircle },
  { status: "no", label: "Can't make it", icon: X },
];
const kindLabel: Record<string, string> = { physical: "In person", online: "Online", hybrid: "In person and online" };
const mailResult = (r: { recipients: number; sent: number }) =>
  r.recipients === 0
    ? "Nobody left to email."
    : r.sent === r.recipients
      ? `Emailed ${r.sent} ${r.sent === 1 ? "person" : "people"}.`
      : `${r.sent} of ${r.recipients} emails were delivered. Check email settings.`;

function EventPage() {
  const { groupId, eventId } = Route.useParams();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(eventQuery(eventId));
  const { event } = data;
  const organizer = data.role === "organizer";

  const callRsvp = useServerFn(setRsvp);
  const callEmail = useServerFn(emailEvent);
  const callDelete = useServerFn(deleteEvent);
  const rsvp = useAction((status: Status) => callRsvp({ data: { eventId, status } }), { success: "Answer saved." });
  const email = useAction((kind: "invite" | "remind") => callEmail({ data: { eventId, kind } }), { success: mailResult });
  const remove = useAction(() => callDelete({ data: { eventId } }), {
    onDone: () => void navigate({ to: "/g/$groupId", params: { groupId } }),
  });
  const by = (s: Status) => data.rsvps.filter((r) => r.status === s);
  const networkName = data.networkName || "LAN over internet";
  // Going and Maybe together: how many people a chosen game may have to take.
  const crowd = (max: number | null) => tooManyPlayers(max, by("yes").length, by("maybe").length);

  return (
    <article>
      <Link to="/g/$groupId" params={{ groupId }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" aria-hidden /> All events
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-mono">
            <When iso={event.starts_at} />
            {event.ends_at ? <> → <When iso={event.ends_at} /></> : null}
          </p>
          <h2 className="mt-1 text-3xl font-semibold">{event.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{kindLabel[event.kind] ?? event.kind}</Badge>
            {event.location ? <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {event.location}</span> : null}
          </div>
        </div>
        {organizer ? (
          <div className="flex gap-2">
            <EventDialog groupId={groupId} event={event} trigger={<Button variant="outline" size="sm"><Pencil className="h-4 w-4" aria-hidden /> Edit</Button>} />
            <Button
              variant="outline"
              size="sm"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm("Delete this event, including its answers and polls?")) remove.mutate(undefined);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </Button>
          </div>
        ) : null}
      </div>
      {event.description ? <p className="mt-4 max-w-2xl whitespace-pre-wrap text-muted-foreground"><LinkedText text={event.description} /></p> : null}
      <div className="mt-4"><EventActions event={event} groupId={groupId} /></div>
      {organizer ? <div className="mt-6 max-w-3xl"><JoinLink groupId={groupId} eventId={eventId} link={data.joinLink} endsAt={joinLinkEndsAt(event)} /></div> : null}
      {event.invitation_image ? <div className="mt-6 aspect-video max-w-3xl overflow-hidden rounded-lg border bg-surface">
        <img src={event.invitation_image} alt={`Invitation for ${event.title}`} width={960} height={540} fetchPriority="high" className="h-full w-full object-contain" />
      </div> : null}

      <section className="mt-8 rounded-lg border border-primary/30 bg-card p-5">
        <h3 className="text-lg font-semibold">Are you coming?</h3>
        {event.rsvp_deadline ? <p className="mt-1 text-sm text-muted-foreground">Please answer by <When iso={event.rsvp_deadline} />.</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {answers.map((a) => (
            <Button
              key={a.status}
              variant={data.myStatus === a.status ? "default" : "outline"}
              aria-pressed={data.myStatus === a.status}
              disabled={rsvp.isPending}
              onClick={() => rsvp.mutate(a.status)}
            >
              <a.icon className="h-4 w-4" aria-hidden /> {a.label}
            </Button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Who's coming</h3>
          {organizer ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={email.isPending} onClick={() => email.mutate("invite")}>
                <Mail className="h-4 w-4" aria-hidden /> Email invitation to everyone
              </Button>
              <Button variant="outline" size="sm" disabled={email.isPending || data.waitingFor.length === 0} onClick={() => email.mutate("remind")}>
                <Mail className="h-4 w-4" aria-hidden /> Remind people who haven't answered
              </Button>
            </div>
          ) : null}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <People title="Coming" names={by("yes").map((r) => r.name)} tone="text-primary" />
          <People title="Maybe" names={by("maybe").map((r) => r.name)} />
          <People title="Can't make it" names={by("no").map((r) => r.name)} />
          <People title="No answer yet" names={data.waitingFor} tone="text-warn" />
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Games</h3>
          {organizer ? <ChooseGames groupId={groupId} eventId={eventId} selected={data.games.map((g) => g.id)} /> : null}
        </div>
        {data.games.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No games chosen yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {data.games.map((g) => (
              <li key={g.id} className="rounded-lg border border-border bg-card p-4">
                <Link to="/g/$groupId/games" params={{ groupId }} hash={`game-${g.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{g.name}</Link>
                {g.genre ? <p className="text-sm text-muted-foreground">{g.genre}</p> : null}
                {g.needs_network ? <Badge variant="outline" className="mt-2 border-warn/60 text-warn">Needs {networkName}</Badge> : null}
                {crowd(g.max_players) !== null ? (
                  <p role="note" className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-md border border-warn/50 p-2 text-sm text-warn">
                    <TriangleAlert className="mt-0.5 h-4 w-4" aria-hidden />
                    <span>
                      Takes up to {g.max_players} players, and {crowd(g.max_players)} people are coming or might come. Not everyone can play this at the same time.
                    </span>
                  </p>
                ) : null}
                {g.install_notes ? <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{g.install_notes}</p> : null}
              </li>
            ))}
          </ul>
        )}
        {needsNetwork(data.games, data.servers) ? (
          <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg border border-warn/50 bg-card p-4 text-sm" role="note">
            <Network className="mt-0.5 h-4 w-4 text-warn" aria-hidden />
            <p>
              Playing from home? This event includes games that only work over {networkName}.{" "}
              <Link to="/g/$groupId/servers" params={{ groupId }} hash="network" className="text-primary underline-offset-4 hover:underline">
                Get connected before the party
              </Link>.
            </p>
          </div>
        ) : null}
        {data.servers.length > 0 ? (
          <div className="mt-6">
            <h4 className="label-mono">Servers for these games</h4>
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-card">
              {data.servers.map((s) => (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <Link to="/g/$groupId/servers" params={{ groupId }} hash={`server-${s.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{s.name}</Link>
                    <p className="truncate text-sm text-muted-foreground">{s.game_name} · <span className="font-mono">{s.address}</span></p>
                  </div>
                  <Badge variant={s.status === "online" ? "default" : "secondary"}>{statusLabel[s.status as ServerStatus] ?? s.status}</Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Polls</h3>
          {organizer ? (
            <PollDialog groupId={groupId} eventId={eventId} trigger={<Button variant="outline" size="sm"><Plus className="h-4 w-4" aria-hidden /> New poll</Button>} />
          ) : null}
        </div>
        {data.polls.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No polls for this event.</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {data.polls.map((p) => (
              <li key={p.id}>
                <Link
                  to="/g/$groupId/polls/$pollId"
                  params={{ groupId, pollId: p.id }}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-4 hover:border-primary/60"
                >
                  <span className="truncate font-medium">{p.question}</span>
                  {p.voted ? <Badge variant="secondary">Voted</Badge> : <Badge variant="outline" className="border-warn/60 text-warn">Vote needed</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

function People({ title, names, tone = "" }: { title: string; names: string[]; tone?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="label-mono">{title}</p>
      <p className={`mt-1 font-display text-3xl font-semibold ${tone}`}>{names.length}</p>
      <ul className="mt-2 space-y-0.5 text-sm text-muted-foreground">
        {names.map((n, i) => <li key={`${n}-${i}`} className="truncate">{n}</li>)}
      </ul>
    </div>
  );
}

function ChooseGames({ groupId, eventId, selected }: { groupId: string; eventId: string; selected: string[] }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(selected);
  const games = useQuery({ ...gamesQuery(groupId), enabled: open });
  const call = useServerFn(setEventGames);
  const save = useAction(() => call({ data: { eventId, gameIds: picked } }), { success: "Games updated.", onDone: () => setOpen(false) });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setPicked(selected);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Choose games</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Games for this event</DialogTitle>
          <DialogDescription>Pick from your group's games library.</DialogDescription>
        </DialogHeader>
        {games.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The library is empty.{" "}
            <Link to="/g/$groupId/games" params={{ groupId }} className="text-primary underline">Add games first</Link>.
          </p>
        ) : (
          <ul className="grid gap-2">
            {games.data?.map((g) => (
              <li key={g.id}>
                <label className="flex items-center gap-3 rounded-md border border-border p-3 text-sm">
                  <Checkbox
                    checked={picked.includes(g.id)}
                    onCheckedChange={(c) => setPicked((p) => (c === true ? [...p, g.id] : p.filter((x) => x !== g.id)))}
                  />
                  {g.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        <Button disabled={save.isPending} onClick={() => save.mutate(undefined)}>
          {save.isPending ? "Saving…" : "Save games"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
