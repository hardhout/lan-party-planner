import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Send, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field, str, When } from "@/components/app/bits";
import { JoinLink } from "@/components/app/join-link";
import { MemberPermissions, Proposals, SENT_FOR_APPROVAL } from "@/components/app/proposals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { addKnownPeople, inviteMember, removeMember, revokeInvite, setMemberRole } from "@/lib/groups.functions";
import { pageHead } from "@/lib/head";
import { contribution } from "@/lib/permissions";
import { groupQuery, knownPeopleQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/members")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(groupQuery(params.groupId)),
  head: () => pageHead("Members", "People in this group and pending invitations."),
  errorComponent: () => <Empty title="Members could not be loaded" />,
  notFoundComponent: () => <Empty title="Not found" />,
  component: Members,
});

const copy = (link: string) =>
  navigator.clipboard.writeText(link).then(
    () => toast.success("Invitation link copied."),
    () => toast.message("Copy this link", { description: link }),
  );

function Members() {
  const { groupId } = Route.useParams();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(groupQuery(groupId));
  const organizer = data.role === "organizer";
  const canInvite = contribution(data.role, data.permissions.invites, user.id) !== "refuse";

  const callInvite = useServerFn(inviteMember);
  const callRevoke = useServerFn(revokeInvite);
  const callRole = useServerFn(setMemberRole);
  const callRemove = useServerFn(removeMember);
  const invite = useAction((email: string) => callInvite({ data: { groupId, email } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : r.emailed ? "Invitation emailed." : "Invitation created. Email isn't set up, so copy the link below and send it yourself."),
  });
  const revoke = useAction((inviteId: string) => callRevoke({ data: { groupId, inviteId } }), { success: "Invitation withdrawn." });
  const setRole = useAction((d: { userId: string; role: "organizer" | "member" }) => callRole({ data: { groupId, ...d } }));
  const remove = useAction((userId: string) => callRemove({ data: { groupId, userId } }), {
    onDone: () => undefined,
  });
  const leave = useAction(() => callRemove({ data: { groupId, userId: user.id } }), {
    onDone: () => void navigate({ to: "/groups" }),
  });

  return (
    <section className="grid gap-10">
      {canInvite ? (
        <div>
          <h2 className="text-xl font-semibold">Invite someone</h2>
          <p className="mt-1 text-sm text-muted-foreground">New people join with an invitation, which stays valid for 14 days. People from your other groups can be added straight away below.</p>
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              invite.mutate(str(new FormData(form).get("email")), { onSuccess: () => form.reset() });
            }}
          >
            <div className="min-w-0 flex-1 basis-64">
              <Field label="Email address">
                <Input name="email" type="email" required placeholder="friend@example.com" />
              </Field>
            </div>
            <Button type="submit" disabled={invite.isPending}>
              <Send className="h-4 w-4" aria-hidden /> {invite.isPending ? "Inviting…" : "Send invitation"}
            </Button>
          </form>
          <KnownPeople groupId={groupId} needsApproval={!organizer && data.permissions.invites === "review"} />
          <div className="mt-5 empty:hidden"><Proposals groupId={groupId} area="invites" /></div>
          {data.invitations.length > 0 ? (
            <ul className="mt-5 divide-y divide-border rounded-lg border border-border bg-card">
              {data.invitations.map((i) => (
                <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{i.email}</p>
                    <p className="text-sm text-muted-foreground">Waiting · expires <When iso={i.expiresAt} dateOnly /></p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" onClick={() => void copy(i.link)}>
                      <Copy className="h-4 w-4" aria-hidden /> Copy link
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => revoke.mutate(i.id)}>Withdraw</Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {organizer ? <JoinLink groupId={groupId} link={data.joinLink} /> : null}

      <div>
        <h2 className="text-xl font-semibold">Members ({data.members.length})</h2>
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">
          {data.members.map((m) => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 truncate font-medium">
                  {m.name}
                  {m.role === "organizer" ? <Badge variant="secondary">Organizer</Badge> : null}
                  {m.id === user.id ? <span className="text-sm font-normal text-muted-foreground">(you)</span> : null}
                </div>
                <p className="truncate text-sm text-muted-foreground">{m.email}</p>
              </div>
              {organizer && m.id !== user.id ? (
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRole.mutate({ userId: m.id, role: m.role === "organizer" ? "member" : "organizer" })}
                  >
                    {m.role === "organizer" ? "Make member" : "Make organizer"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm(`Remove ${m.name} from this group?`)) remove.mutate(m.id);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          className="mt-4"
          disabled={leave.isPending}
          onClick={() => {
            if (window.confirm("Leave this group? You'll need an invitation or a join link to come back.")) leave.mutate(undefined);
          }}
        >
          Leave this group
        </Button>
      </div>
      {organizer ? <MemberPermissions groupId={groupId} permissions={data.permissions} /> : null}
    </section>
  );
}

/** People the signed-in person already shares another group with: they are added at once, without an invitation. */
function KnownPeople({ groupId, needsApproval }: { groupId: string; needsApproval: boolean }) {
  const { data: people } = useQuery(knownPeopleQuery(groupId));
  const [picked, setPicked] = useState<string[]>([]);
  const call = useServerFn(addKnownPeople);
  const chosen = picked.filter((id) => people?.some((p) => p.id === id));
  const add = useAction(() => call({ data: { groupId, userIds: chosen } }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : `${r.added} ${r.added === 1 ? "person" : "people"} added to this group.`),
    onDone: () => setPicked([]),
  });
  if (!people || people.length === 0) return null;
  return (
    <div className="mt-6 rounded-lg border border-border bg-card p-4">
      <h3 className="text-lg font-semibold">People from your other groups</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {needsApproval
          ? "Tick who should join. Once an organizer approves, they become members straight away and are told by email."
          : "Tick who should join. They become members straight away, without an invitation, and are told by email."}
      </p>
      <ul className="mt-3 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
        {people.map((p) => (
          <li key={p.id}>
            <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md border border-border p-3 text-sm">
              <Checkbox
                checked={picked.includes(p.id)}
                onCheckedChange={(c) => setPicked((ids) => (c === true ? [...ids, p.id] : ids.filter((x) => x !== p.id)))}
              />
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground" title={p.groups}>In {p.groups}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Button className="mt-3" disabled={chosen.length === 0 || add.isPending} onClick={() => add.mutate(undefined)}>
        <UserPlus className="h-4 w-4" aria-hidden /> {add.isPending ? "Adding…" : chosen.length > 0 ? `Add ${chosen.length} to this group` : "Add to this group"}
      </Button>
    </div>
  );
}
