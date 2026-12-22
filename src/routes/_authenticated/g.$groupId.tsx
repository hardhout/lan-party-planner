import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { Empty } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/head";
import { groupQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(groupQuery(params.groupId)),
  head: ({ loaderData }) => pageHead(loaderData?.group.name ?? "Group", "Events, games, servers, files, polls and members of this group."),
  errorComponent: () => (
    <Empty title="You can't open this group">
      <p>It may not exist, or you are not a member.</p>
      <Button asChild variant="outline" className="mt-4">
        <Link to="/groups">Back to your groups</Link>
      </Button>
    </Empty>
  ),
  notFoundComponent: () => <Empty title="Group not found" />,
  component: GroupLayout,
});

const tab =
  "whitespace-nowrap border-b-2 border-transparent px-1 pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground";

/** How many member additions wait for an organizer in this section. */
function Waiting({ n }: { n: number }) {
  if (n === 0) return null;
  return (
    <>
      {" "}
      <span className="rounded-full bg-warn/20 px-1.5 py-0.5 text-xs text-warn">
        {n}<span className="sr-only"> waiting for approval</span>
      </span>
    </>
  );
}

function GroupLayout() {
  const { groupId } = Route.useParams();
  const { data } = useSuspenseQuery(groupQuery(groupId));
  const params = { groupId };
  return (
    <div>
      <Link to="/groups" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" aria-hidden /> All groups
      </Link>
      <h1 className="mt-2 truncate text-3xl font-semibold">{data.group.name}</h1>
      {data.group.description ? <p className="mt-1 text-muted-foreground">{data.group.description}</p> : null}
      <nav className="mt-6 flex gap-6 overflow-x-auto border-b border-border" aria-label="Group sections">
        <Link to="/g/$groupId" params={params} activeOptions={{ exact: true }} className={tab}>Events</Link>
        <Link to="/g/$groupId/games" params={params} className={tab}>Games<Waiting n={data.waiting.games} /></Link>
        <Link to="/g/$groupId/servers" params={params} className={tab}>Servers<Waiting n={data.waiting.servers} /></Link>
        <Link to="/g/$groupId/files" params={params} className={tab}>Files<Waiting n={data.waiting.files} /></Link>
        <Link to="/g/$groupId/polls" params={params} className={tab}>Polls<Waiting n={data.waiting.polls} /></Link>
        <Link to="/g/$groupId/members" params={params} className={tab}>Members<Waiting n={data.waiting.invites} /></Link>
      </nav>
      <div className="pt-8">
        <Outlet />
      </div>
    </div>
  );
}
