import { AdminError, AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { When } from "@/components/app/bits";
import { JoinLink } from "@/components/app/join-link";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { joinGroupAsAdmin } from "@/lib/admin.functions";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin/groups")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Groups", "Manage every group on this LAN Party Planner installation."),
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
  component: AdminPage,
});

function AdminPage() {
  const { data } = useSuspenseQuery(adminQuery);
  const navigate = useNavigate();
  const callJoin = useServerFn(joinGroupAsAdmin);
  const join = useAction((groupId: string) => callJoin({ data: { groupId } }), {
    success: "You are now an organizer of this group.",
  });
  return (
    <section className="min-w-0">
      <h2 className="text-2xl font-semibold">Groups</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Every group on this installation, whoever started it. Joining makes you an organizer of that group, and you
        show in its member list. You can create, replace or turn off each group's join link here without joining.
      </p>
      {data.groups.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nobody has started a group yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card" aria-label="All groups">
          {data.groups.map((g) => (
            <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{g.name}</p>
                <p className="truncate text-muted-foreground">
                  {g.creator ? `Started by ${g.creator} · ` : ""}{g.members} {g.members === 1 ? "member" : "members"} · <When iso={g.created_at} dateOnly />
                  {g.role === "member" ? " · you are a member" : ""}
                </p>
              </div>
              {g.role === "organizer" ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/g/$groupId" params={{ groupId: g.id }}>Open<span className="sr-only"> {g.name}</span></Link>
                </Button>
              ) : (
                <Button
                  size="sm" disabled={join.isPending}
                  onClick={() => join.mutate(g.id, { onSuccess: () => void navigate({ to: "/g/$groupId", params: { groupId: g.id } }) })}
                >
                  {g.role === "member" ? "Become organizer" : "Join as organizer"}<span className="sr-only"> of {g.name}</span>
                </Button>
              )}
              <details className="col-span-2">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  Join link{g.joinLink ? " (on)" : " (off)"}<span className="sr-only"> for {g.name}</span>
                </summary>
                <div className="mt-3"><JoinLink groupId={g.id} link={g.joinLink} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}

    </section>
  );
}
