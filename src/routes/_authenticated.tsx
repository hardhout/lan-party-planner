import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LogOut, Settings, UserRound } from "lucide-react";
import { AppVersion, Logo } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout } from "@/lib/auth.functions";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ context, location }) => {
    if (context.me.needsSetup) throw redirect({ to: "/setup" });
    if (!context.me.user) throw redirect({ to: "/auth", search: { next: location.href } });
    return { user: context.me.user };
  },
  component: Shell,
});

function Shell() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const signOut = useServerFn(logout);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <Link to="/groups" className="flex min-w-0 items-center gap-2.5">
            <Logo className="h-7 w-7 shrink-0" />
            <span className="truncate font-display font-semibold">LAN Party Planner</span>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="max-w-[55vw] gap-2">
                <UserRound className="h-4 w-4 shrink-0" aria-hidden />
                <span className="truncate">{user.name}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/account">
                  <UserRound className="h-4 w-4" aria-hidden /> My account
                </Link>
              </DropdownMenuItem>
              {user.isAdmin ? (
                <DropdownMenuItem asChild>
                  <Link to="/admin">
                    <Settings className="h-4 w-4" aria-hidden /> Installation settings
                  </Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  void (async () => {
                    await signOut();
                    await queryClient.invalidateQueries();
                    await navigate({ to: "/auth" });
                  })()
                }
              >
                <LogOut className="h-4 w-4" aria-hidden /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </div>
      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 pb-6 text-xs text-muted-foreground">
        <span>This app uses one essential cookie only to keep you signed in.</span>
        <AppVersion />
      </footer>
    </div>
  );
}
