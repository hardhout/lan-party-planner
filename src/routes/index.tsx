import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { CalendarCheck, Gamepad2, Mail, Vote } from "lucide-react";
import { Logo } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    if (context.me.needsSetup) throw redirect({ to: "/setup" });
    if (context.me.user) throw redirect({ to: "/groups" });
  },
  head: () =>
    pageHead(
      "Plan LAN parties without the chasing",
      "Pick a date, vote on games and see who's coming. LAN Party Planner runs on your own server.",
    ),
  component: Index,
});

const points = [
  { icon: CalendarCheck, title: "Events", text: "One page per LAN party: who's coming, what's being played, what's still undecided." },
  { icon: Vote, title: "Polls", text: "Dates, games, food. One poll, reachable from email or a shared link." },
  { icon: Gamepad2, title: "Games", text: "Your group's permanent library with install notes for every title." },
  { icon: Mail, title: "Reminders", text: "Only the people who haven't answered get nudged. Nobody else is bothered." },
];

function Index() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-8">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-lg font-semibold">LAN Party Planner</span>
        </div>
        <Button asChild variant="outline">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>
      <section className="flex flex-1 flex-col justify-center py-16">
        <p className="label-mono">Invitation only · self-hosted</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.05] sm:text-6xl">
          Get the whole group to <span className="text-primary">actually decide</span>.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">
          Plan LAN parties with your friends: pick a date, vote on games and see who's coming, without
          chasing anyone through chat.
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to="/auth">Sign in to your group</Link>
          </Button>
        </div>
        <ul className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {points.map((p) => (
            <li key={p.title} className="rounded-lg border border-border bg-card p-4">
              <p.icon className="h-5 w-5 text-primary" aria-hidden />
              <h2 className="mt-3 text-base font-semibold">{p.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{p.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
