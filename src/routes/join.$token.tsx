import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell, Field, str, When } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { pageHead } from "@/lib/head";
import { acceptJoinLink, requestJoin } from "@/lib/join.functions";
import { joinLinkQuery } from "@/lib/queries";

export const Route = createFileRoute("/join/$token")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(joinLinkQuery(params.token)),
  head: () => ({
    meta: [...pageHead("Join a group", "Join a group on LAN Party Planner with the link you were given.").meta, { name: "robots", content: "noindex" }],
  }),
  errorComponent: () => <Invalid />,
  notFoundComponent: () => <Invalid />,
  component: Join,
});

function Invalid() {
  return (
    <AuthShell title="This link no longer works" lead="It was replaced or turned off, or the event it was for is over. Ask the organizer for a new one.">
      <Button asChild variant="outline">
        <Link to="/auth">Go to sign in</Link>
      </Button>
    </AuthShell>
  );
}

function Join() {
  const { token } = Route.useParams();
  const { data: link } = useSuspenseQuery(joinLinkQuery(token));
  const navigate = useNavigate();
  const call = useServerFn(acceptJoinLink);
  const callRequest = useServerFn(requestJoin);
  const [mailed, setMailed] = useState<{ email: string; emailed: boolean } | null>(null);
  const request = useAction((d: { name: string; email: string; password: string }) => callRequest({ data: { token, ...d } }).then((r) => ({ ...r, email: d.email })), {
    onDone: (r) => setMailed(r),
  });
  const join = useAction(() => call({ data: { token } }), {
    onDone: (r) =>
      void (r.eventId
        ? navigate({ to: "/g/$groupId/events/$eventId", params: { groupId: r.groupId, eventId: r.eventId } })
        : navigate({ to: "/g/$groupId", params: { groupId: r.groupId } })),
  });
  if (!link) return <Invalid />;

  const lead = link.eventTitle && link.startsAt
    ? <>You're invited to <strong className="text-foreground">{link.eventTitle}</strong> on <When iso={link.startsAt} />. Joining makes you a member of {link.groupName}.</>
    : <>Joining makes you a member of this group: you see its events, games and polls.</>;
  return (
    <AuthShell title={`Join ${link.groupName}`} lead={lead}>
      {link.signedInAs ? (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            {link.member ? "You are already a member of this group." : <>You are signed in as {link.signedInAs}.</>}
          </p>
          <Button onClick={() => join.mutate(undefined)} disabled={join.isPending}>
            {join.isPending ? "Opening…" : link.member ? (link.eventId ? "Open the event" : "Open the group") : "Join the group"}
          </Button>
        </div>
      ) : mailed ? (
        mailed.emailed ? (
          <p className="rounded-md border border-border bg-surface p-4 text-sm">
            Check your inbox: we sent an email to <strong>{mailed.email}</strong>. Open the link in it to confirm your address and join. It works for 24 hours.
          </p>
        ) : (
          <p role="alert" className="rounded-md border border-border bg-surface p-4 text-sm text-warn">
            The confirmation email could not be sent, because email is not working on this installation. Ask the organizer to invite you instead.
          </p>
        )
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            request.mutate({ name: str(f.get("name")), email: str(f.get("email")), password: str(f.get("password")) });
          }}
        >
          <Field label="Your name" hint="Shown to the other people in your group.">
            <Input name="name" required maxLength={80} autoComplete="name" />
          </Field>
          <Field label="Email address" hint="We email you a link to confirm this address before you join.">
            <Input name="email" type="email" required maxLength={200} autoComplete="email" />
          </Field>
          <Field label="Choose a password" hint="At least 8 characters. You can also sign in with an email link later.">
            <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <Button type="submit" disabled={request.isPending}>
            {request.isPending ? "Sending…" : "Email me a confirmation link"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link to="/auth" search={{ next: `/join/${token}` }} className="text-primary underline-offset-4 hover:underline">Sign in to join</Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
