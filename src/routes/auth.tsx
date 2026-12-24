import { useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AuthShell, Field, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAction } from "@/hooks/use-action";
import { login, requestLoginLink } from "@/lib/auth.functions";
import { pageHead, safeNext } from "@/lib/head";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { next?: string } => {
    const next = safeNext(s["next"]);
    return next ? { next } : {};
  },
  beforeLoad: ({ context, search }) => {
    if (context.me.needsSetup) throw redirect({ to: "/setup" });
    if (context.me.user) throw redirect({ to: search.next ?? "/groups" });
  },
  head: () => pageHead("Sign in", "Sign in to LAN Party Planner with your password or a one-time email link."),
  component: Auth,
});

function Auth() {
  const { next } = Route.useSearch();
  const router = useRouter();
  const callLogin = useServerFn(login);
  const callLink = useServerFn(requestLoginLink);
  const [linkSent, setLinkSent] = useState(false);

  const signIn = useAction((d: { email: string; password: string }) => callLogin({ data: d }), {
    onDone: (r) => {
      if (!r.ok) {
        toast.error(r.error, { id: "password-sign-in-error" });
        return;
      }
      toast.dismiss("password-sign-in-error");
      // The auth guard on this page sends signed-in people on to where they were going.
      void router.invalidate();
    },
  });
  const sendLink = useAction((d: { email: string }) => callLink({ data: d }), { onDone: () => setLinkSent(true) });

  return (
    <AuthShell title="Sign in" lead={next ? "Sign in to continue where you were going." : "New here? Ask a group organizer for an invitation or a join link."}>
      <Tabs defaultValue="password">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="password">Password</TabsTrigger>
          <TabsTrigger value="link">Email link</TabsTrigger>
        </TabsList>
        <TabsContent value="password">
          <form
            className="mt-4 grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              signIn.mutate({ email: str(f.get("email")), password: str(f.get("password")) });
            }}
          >
            <Field label="Email">
              <Input name="email" type="email" required autoComplete="email" />
            </Field>
            <Field label="Password">
              <Input name="password" type="password" required autoComplete="current-password" />
            </Field>
            <Button type="submit" disabled={signIn.isPending}>
              {signIn.isPending ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </TabsContent>
        <TabsContent value="link">
          {linkSent ? (
            <p className="mt-4 rounded-md border border-border bg-surface p-4 text-sm">
              If that address has an account, a sign-in link is on its way. It works once and expires in 30 minutes.
            </p>
          ) : (
            <form
              className="mt-4 grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                sendLink.mutate({ email: str(new FormData(e.currentTarget).get("email")) });
              }}
            >
              <Field label="Email" hint="We'll email you a link that signs you in without a password.">
                <Input name="email" type="email" required autoComplete="email" />
              </Field>
              <Button type="submit" disabled={sendLink.isPending}>
                {sendLink.isPending ? "Sending…" : "Email me a sign-in link"}
              </Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
    </AuthShell>
  );
}
