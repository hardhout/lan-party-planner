import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Field, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { updateAccount } from "@/lib/auth.functions";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => pageHead("My account", "Change your name or password."),
  component: Account,
});

function Account() {
  const { user } = Route.useRouteContext();
  const call = useServerFn(updateAccount);
  const save = useAction(
    (d: { name: string; newPassword?: string; currentPassword?: string }) => call({ data: d }),
    { success: "Saved." },
  );
  return (
    <main className="max-w-md">
      <p className="label-mono">Account</p>
      <h1 className="mt-1 text-3xl font-semibold">My account</h1>
      <p className="mt-2 text-sm text-muted-foreground">Signed in as {user.email}</p>
      <form
        className="mt-6 grid gap-4 rounded-lg border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const newPassword = str(f.get("newPassword"));
          save.mutate(
            { name: str(f.get("name")), ...(newPassword ? { newPassword, currentPassword: str(f.get("currentPassword")) } : {}) },
            { onSuccess: () => form.reset() },
          );
        }}
      >
        <Field label="Name">
          <Input name="name" required maxLength={80} defaultValue={user.name} />
        </Field>
        <Field label="New password" hint="Leave empty to keep your current password.">
          <Input name="newPassword" type="password" minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="Current password" hint="Only needed when you set a new password.">
          <Input name="currentPassword" type="password" autoComplete="current-password" />
        </Field>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
      </form>
    </main>
  );
}
