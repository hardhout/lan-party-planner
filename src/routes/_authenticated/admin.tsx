import { AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { ArrowLeft, Files, Gamepad2, LayoutDashboard, Mail, Settings, Users } from "lucide-react";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: ({ context }) => {
    if (!context.user.isAdmin) throw redirect({ to: "/groups" });
  },
  head: () => pageHead("Administration", "Manage this LAN Party Planner installation."),
  notFoundComponent: AdminNotFound,
  component: AdminLayout,
});

const sections = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard },
  { to: "/admin/settings", label: "Settings", icon: Settings },
  { to: "/admin/groups", label: "Groups", icon: Users },
  { to: "/admin/games", label: "Games", icon: Gamepad2 },
  { to: "/admin/files", label: "Files", icon: Files },
  { to: "/admin/emails", label: "Email history", icon: Mail },
] as const;

function AdminLayout() {
  return (
    <main>
      <Link to="/groups" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Your groups
      </Link>
      <div className="mt-5 border-b border-border pb-5">
        <p className="label-mono">Installation admin</p>
        <h1 className="mt-1 text-3xl font-semibold">Administration</h1>
        <p className="mt-2 text-sm text-muted-foreground">Manage this installation. Group organizers do not have access to this area.</p>
      </div>
      <div className="mt-6 grid min-w-0 gap-6 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-8">
        <nav aria-label="Administration" className="flex flex-wrap gap-1 self-start md:sticky md:top-20 md:flex-col">
          {sections.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} activeOptions={{ exact: true }}
              className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              activeProps={{ className: "bg-accent text-accent-foreground", "aria-current": "page" }}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden />{label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </main>
  );
}
