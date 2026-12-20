import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell, Field, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { setupAdmin } from "@/lib/auth.functions";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/setup")({
  beforeLoad: ({ context }) => {
    if (!context.me.needsSetup) throw redirect({ to: "/" });
  },
  head: () => pageHead("First-time setup", "Create the first account for this LAN Party Planner installation."),
  component: Setup,
});

function Setup() {
  const navigate = useNavigate();
  const call = useServerFn(setupAdmin);
  const setup = useAction((d: { name: string; email: string; password: string }) => call({ data: d }), {
    onDone: () => void navigate({ to: "/groups" }),
  });
  return (
    <AuthShell
      title="Welcome. Let's set things up."
      lead="This installation is brand new. Create the first account; it manages email settings and can start groups."
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setup.mutate({ name: str(f.get("name")), email: str(f.get("email")), password: str(f.get("password")) });
        }}
      >
        <Field label="Your name">
          <Input name="name" required maxLength={80} autoComplete="name" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Button type="submit" disabled={setup.isPending}>
          {setup.isPending ? "Creating…" : "Create admin account"}
        </Button>
      </form>
    </AuthShell>
  );
}
