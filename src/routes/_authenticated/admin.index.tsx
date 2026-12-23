import { AdminError, AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Files, Gamepad2, Mail, Settings, Users } from "lucide-react";
import { formatBytes } from "@/lib/file-fields";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Admin overview", "Overview of groups, shared libraries and email on this LAN Party Planner installation."),
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
  component: AdminOverview,
});

function AdminOverview() {
  const { data } = useSuspenseQuery(adminQuery);
  const stored = data.files.reduce((sum, file) => sum + file.size, 0);
  const cards = [
    { to: "/admin/settings", title: "Settings", icon: Settings, summary: data.smtp ? "Email configured" : "Email not configured", description: "Set the app’s web address and email delivery. Send a test email." },
    { to: "/admin/groups", title: "Groups", icon: Users, summary: `${data.groups.length} groups`, description: "See every group and join as a visible organizer." },
    { to: "/admin/games", title: "Games", icon: Gamepad2, summary: `${data.games.length} games · ${data.games.filter((g) => g.custom).length} custom`, description: "Manage shared custom games and mark existing games as custom." },
    { to: "/admin/files", title: "Files", icon: Files, summary: `${data.files.length} files · ${formatBytes(stored)}`, description: "Review the shared library and remove files from every group." },
    { to: "/admin/emails", title: "Email history", icon: Mail, summary: `${data.outbox.length} recent attempts`, description: "Check recorded email attempts and their delivery status." },
  ] as const;
  return (
    <section>
      <h2 className="text-2xl font-semibold">Overview</h2>
      <p className="mt-2 text-sm text-muted-foreground">Choose a section to manage. Each has its own screen.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {cards.map(({ to, title, icon: Icon, summary, description }) => (
          <Link key={to} to={to} className="group rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring">
            <div className="flex items-center justify-between gap-3">
              <Icon className="h-5 w-5 text-primary" aria-hidden />
              <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" aria-hidden />
            </div>
            <h3 className="mt-4 font-semibold">{title}</h3>
            <p className="mt-1 font-mono text-xs text-primary">{summary}</p>
            <p className="mt-3 text-sm text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
