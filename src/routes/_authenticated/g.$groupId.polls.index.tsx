import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Empty, When } from "@/components/app/bits";
import { PollDialog } from "@/components/app/poll-form";
import { Proposals } from "@/components/app/proposals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/head";
import { contribution } from "@/lib/permissions";
import { groupQuery, pollsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/polls/")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(pollsQuery(params.groupId)),
  head: () => pageHead("Polls", "Decisions your group is voting on."),
  errorComponent: () => <Empty title="Polls could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Polls,
});

function Polls() {
  const { groupId } = Route.useParams();
  const navigate = useNavigate();
  const { data: polls } = useSuspenseQuery(pollsQuery(groupId));
  const { data: group } = useSuspenseQuery(groupQuery(groupId));
  const { user } = Route.useRouteContext();
  const organizer = contribution(group.role, group.permissions.polls, user.id) !== "refuse";
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Polls</h2>
        {organizer ? (
          <PollDialog
            groupId={groupId}
            onCreated={(id) => void navigate({ to: "/g/$groupId/polls/$pollId", params: { groupId, pollId: id } })}
            trigger={<Button><Plus className="h-4 w-4" aria-hidden /> New poll</Button>}
          />
        ) : null}
      </div>
      <div className="mt-4">
        <Proposals groupId={groupId} area="polls" />
        {polls.length === 0 ? (
          <Empty title="No polls yet">
            {organizer ? "Ask the group to decide on games, a date or anything else." : "Nothing to vote on right now."}
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {polls.map((p) => (
              <li key={p.id}>
                <Link
                  to="/g/$groupId/polls/$pollId"
                  params={{ groupId, pollId: p.id }}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/60"
                >
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold">{p.question}</h3>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {p.voters} of {group.members.length} voted
                      {p.event_title ? ` · ${p.event_title}` : ""}
                      {p.closes_at ? <> · closes <When iso={p.closes_at} /></> : null}
                    </p>
                  </div>
                  {p.voted ? <Badge variant="secondary">Voted</Badge> : <Badge variant="outline" className="border-warn/60 text-warn">Vote needed</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
