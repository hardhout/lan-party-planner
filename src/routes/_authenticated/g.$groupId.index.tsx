import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { MapPin, Plus } from "lucide-react";
import { Empty, When } from "@/components/app/bits";
import { EventDialog } from "@/components/app/event-form";
import { EventActions } from "@/components/app/event-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { eventsQuery, groupQuery } from "@/lib/queries";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/g/$groupId/")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(eventsQuery(params.groupId)),
  head: () => pageHead("Events", "Upcoming LAN parties and past events for your group."),
  errorComponent: () => <Empty title="Events could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Events,
});

const myLabel: Record<string, string> = { yes: "You're coming", maybe: "You said maybe", no: "You can't make it" };

function Events() {
  const { groupId } = Route.useParams();
  const navigate = useNavigate();
  const { data: events } = useSuspenseQuery(eventsQuery(groupId));
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const nowIso = new Date().toISOString();
  const upcoming = events.filter((e) => (e.ends_at ?? e.starts_at) >= nowIso).reverse();
  const past = events.filter((e) => (e.ends_at ?? e.starts_at) < nowIso);

  const card = (e: (typeof events)[number], showActions: boolean) => (
    <li key={e.id} className="rounded-lg border border-border bg-card transition-colors hover:border-primary/60">
      <Link
        to="/g/$groupId/events/$eventId"
        params={{ groupId, eventId: e.id }}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg p-4"
      >
        <div className="min-w-0">
          <p className="label-mono"><When iso={e.starts_at} /></p>
          <h3 className="mt-1 truncate text-lg font-semibold">{e.title}</h3>
          <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
            {e.location ? <><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {e.location} · </> : null}
            {e.yes} coming{e.maybe ? `, ${e.maybe} maybe` : ""}
          </p>
        </div>
        {e.my_status ? (
          <Badge variant={e.my_status === "yes" ? "default" : "secondary"}>{myLabel[e.my_status]}</Badge>
        ) : (
          <Badge variant="outline" className="border-warn/60 text-warn">Answer needed</Badge>
        )}
      </Link>
      {showActions ? <div className="px-4 pb-4"><EventActions event={e} groupId={groupId} /></div> : null}
    </li>
  );

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Upcoming</h2>
        {group.role === "organizer" ? (
          <EventDialog
            groupId={groupId}
            onSaved={(id) => void navigate({ to: "/g/$groupId/events/$eventId", params: { groupId, eventId: id } })}
            trigger={<Button><Plus className="h-4 w-4" aria-hidden /> New event</Button>}
          />
        ) : null}
      </div>
      <div className="mt-4">
        {upcoming.length === 0 ? (
          <Empty title="Nothing planned yet">
            {group.role === "organizer" ? "Plan the next LAN party and invite the group." : "Your organizer hasn't planned the next LAN party yet."}
          </Empty>
        ) : (
          <ul className="grid gap-3">{upcoming.map((e) => card(e, true))}</ul>
        )}
      </div>
      {past.length > 0 ? (
        <>
          <h2 className="mt-10 text-xl font-semibold">Past</h2>
          <ul className="mt-4 grid gap-3 opacity-80">{past.map((e) => card(e, false))}</ul>
        </>
      ) : null}
    </section>
  );
}
