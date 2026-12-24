import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { pageHead } from "@/lib/head";
import { confirmJoin } from "@/lib/join.functions";
import { signupQuery } from "@/lib/queries";

export const Route = createFileRoute("/confirm/$token")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(signupQuery(params.token)),
  head: () => ({
    meta: [...pageHead("Confirm your email address", "Confirm your email address to join a group on LAN Party Planner.").meta, { name: "robots", content: "noindex" }],
  }),
  errorComponent: () => <Invalid />,
  notFoundComponent: () => <Invalid />,
  component: Confirm,
});

function Invalid() {
  return (
    <AuthShell title="This link no longer works" lead="Confirmation links work once and for 24 hours. Open the join link again to get a new email, or sign in if you already confirmed.">
      <Button asChild variant="outline">
        <Link to="/auth">Go to sign in</Link>
      </Button>
    </AuthShell>
  );
}

function Confirm() {
  const { token } = Route.useParams();
  const { data: signup } = useSuspenseQuery(signupQuery(token));
  const navigate = useNavigate();
  const call = useServerFn(confirmJoin);
  // A button rather than an automatic step: mail scanners that open links must not use the link up.
  const confirm = useAction(() => call({ data: { token } }), {
    onDone: (r) =>
      void (r.eventId
        ? navigate({ to: "/g/$groupId/events/$eventId", params: { groupId: r.groupId, eventId: r.eventId } })
        : navigate({ to: "/g/$groupId", params: { groupId: r.groupId } })),
  });
  // After confirming, the sign-up is used up and this query refetches as empty while the next page loads.
  if (!signup) return confirm.isSuccess ? <AuthShell title="Joining…">{null}</AuthShell> : <Invalid />;
  return (
    <AuthShell title={`Join ${signup.groupName}`} lead={<>Confirm that <strong className="text-foreground">{signup.email}</strong> is your email address. Your account is made and you join the group.</>}>
      <Button onClick={() => confirm.mutate(undefined)} disabled={confirm.isPending}>
        {confirm.isPending ? "Joining…" : "Confirm and join"}
      </Button>
    </AuthShell>
  );
}
