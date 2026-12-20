import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { consumeLink } from "@/lib/auth.functions";
import { pageHead, safeNext } from "@/lib/head";

export const Route = createFileRoute("/link")({
  validateSearch: (s: Record<string, unknown>): { token?: string; next?: string } => {
    const token = s["token"];
    const next = safeNext(s["next"]);
    return { ...(typeof token === "string" ? { token } : {}), ...(next ? { next } : {}) };
  },
  head: () => ({
    meta: [...pageHead("Signing you in", "One-time sign-in link for LAN Party Planner.").meta, { name: "robots", content: "noindex" }],
  }),
  component: LinkPage,
});

function LinkPage() {
  const { token, next } = Route.useSearch();
  const { me } = Route.useRouteContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const consume = useServerFn(consumeLink);
  const started = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const target = next ?? "/groups";
    void (async () => {
      // Already signed in: go straight to the page, even when the link was used before.
      const ok = token ? (await consume({ data: { token } })).ok : false;
      if (!ok && !me.user) return setFailed(true);
      await queryClient.invalidateQueries();
      router.history.push(target);
    })().catch(() => setFailed(true));
  }, [token, next, me, consume, queryClient, router]);

  if (!failed) return <AuthShell title="Signing you in…">{null}</AuthShell>;
  return (
    <AuthShell title="This link no longer works" lead="Sign-in links work once and expire. Sign in to continue.">
      <Button asChild>
        <Link to="/auth" search={next ? { next } : {}}>
          Go to sign in
        </Link>
      </Button>
    </AuthShell>
  );
}
