import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell, Field, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { acceptInvite, logout } from "@/lib/auth.functions";
import { pageHead } from "@/lib/head";
import { inviteQuery } from "@/lib/queries";

export const Route = createFileRoute("/invite/$token")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(inviteQuery(params.token)),
  head: () => ({
    meta: [...pageHead("You're invited", "Accept your invitation to a group on LAN Party Planner.").meta, { name: "robots", content: "noindex" }],
  }),
  errorComponent: () => <Invalid />,
  notFoundComponent: () => <Invalid />,
  component: Invite,
});

function Invalid() {
  return (
    <AuthShell title="This invitation no longer works" lead="It may have expired or been used already. Ask the organizer for a new one.">
      <Button asChild variant="outline">
        <Link to="/auth">Go to sign in</Link>
      </Button>
    </AuthShell>
  );
}

function Invite() {
  const { token } = Route.useParams();
  const { data: invite } = useSuspenseQuery(inviteQuery(token));
  const navigate = useNavigate();
  const router = useRouter();
  const call = useServerFn(acceptInvite);
  const accept = useAction((d: { name?: string; password?: string }) => call({ data: { token, ...d } }), {
    onDone: (r) => void navigate({ to: "/g/$groupId", params: { groupId: r.groupId } }),
  });
  const callLogout = useServerFn(logout);
  const signOut = useAction(() => callLogout(), { onDone: () => void router.invalidate() });
  if (!invite) return <Invalid />;

  return (
    <AuthShell title={`Join ${invite.groupName}`} lead={<>This invitation is for <strong className="text-foreground">{invite.email}</strong>.</>}>
      {invite.step === "join" ? (
        <Button onClick={() => accept.mutate({})} disabled={accept.isPending}>
          {accept.isPending ? "Joining…" : "Join the group"}
        </Button>
      ) : invite.step === "sign-in" ? (
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">You already have an account with this email address. Sign in first, then you can join.</p>
          <Button asChild>
            <Link to="/auth" search={{ next: `/invite/${token}` }}>Sign in to join</Link>
          </Button>
        </div>
      ) : invite.step === "wrong-account" ? (
        <div className="grid gap-4">
          <p role="alert" className="text-sm text-warn">
            You are signed in as {invite.signedInAs}. Sign out, then sign in as {invite.email} to join.
          </p>
          <Button variant="outline" onClick={() => signOut.mutate(undefined)} disabled={signOut.isPending}>
            {signOut.isPending ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            accept.mutate({ name: str(f.get("name")), password: str(f.get("password")) });
          }}
        >
          <Field label="Your name" hint="Shown to the other people in your group.">
            <Input name="name" required maxLength={80} autoComplete="name" />
          </Field>
          <Field label="Choose a password" hint="At least 8 characters. You can also sign in with an email link later.">
            <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <Button type="submit" disabled={accept.isPending}>
            {accept.isPending ? "Joining…" : "Create account and join"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
