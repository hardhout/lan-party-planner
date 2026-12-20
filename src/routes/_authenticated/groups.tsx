import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Users } from "lucide-react";
import { Empty, Field, str } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { createGroup } from "@/lib/groups.functions";
import { pageHead } from "@/lib/head";
import { groupsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/groups")({
  loader: ({ context }) => context.queryClient.ensureQueryData(groupsQuery),
  head: () => pageHead("Your groups", "The gaming groups you belong to on LAN Party Planner."),
  component: Groups,
});

function Groups() {
  const { data: groups } = useSuspenseQuery(groupsQuery);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const call = useServerFn(createGroup);
  const create = useAction((d: { name: string; description: string }) => call({ data: d }), {
    onDone: (r) => void navigate({ to: "/g/$groupId", params: { groupId: r.id } }),
  });

  return (
    <main>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-mono">Groups</p>
          <h1 className="mt-1 text-3xl font-semibold">Your groups</h1>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" aria-hidden /> New group
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Start a new group</DialogTitle>
              <DialogDescription>You become its organizer and can invite people by email.</DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                create.mutate({ name: str(f.get("name")), description: str(f.get("description")) });
              }}
            >
              <Field label="Group name">
                <Input name="name" required maxLength={80} />
              </Field>
              <Field label="Description (optional)">
                <Textarea name="description" maxLength={500} rows={3} />
              </Field>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create group"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="mt-8">
        {groups.length === 0 ? (
          <Empty title="You're not in a group yet">
            Start a group for your LAN crew, or ask an organizer to invite you to theirs.
          </Empty>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  to="/g/$groupId"
                  params={{ groupId: g.id }}
                  className="block h-full rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 truncate text-xl font-semibold">{g.name}</h2>
                    {g.role === "organizer" ? <Badge variant="secondary">Organizer</Badge> : null}
                  </div>
                  {g.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{g.description}</p> : null}
                  <p className="mt-4 flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-4 w-4" aria-hidden /> {g.members} {g.members === 1 ? "member" : "members"}
                    </span>
                    <span className={g.upcoming ? "text-primary" : ""}>
                      {g.upcoming} upcoming {g.upcoming === 1 ? "event" : "events"}
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
