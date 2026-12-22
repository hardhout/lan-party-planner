import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, Mail, Trash2 } from "lucide-react";
import { Empty, When } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { pageHead } from "@/lib/head";
import { castVote, deletePoll, remindPoll } from "@/lib/polls.functions";
import { pollQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/g/$groupId/polls/$pollId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(pollQuery(params.pollId)),
  head: ({ loaderData }) => pageHead(loaderData?.poll.question ?? "Poll", "Cast your vote and see where the group stands."),
  errorComponent: () => <Empty title="This poll could not be opened" />,
  notFoundComponent: () => <Empty title="Poll not found" />,
  component: PollPage,
});

const levels = [
  { value: 2, label: "Definitely" },
  { value: 1, label: "Would join" },
  { value: 0, label: "Not interested" },
];
const modeHint: Record<string, string> = {
  single: "Pick one.",
  multiple: "Pick as many as you like.",
  preference: "Rate each choice, so favourites stand out from games people merely tolerate.",
};

function PollPage() {
  const { groupId, pollId } = Route.useParams();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(pollQuery(pollId));
  const { poll } = data;
  const organizer = data.role === "organizer";
  const [ballot, setBallot] = useState<Record<string, number>>(data.mine);

  const callVote = useServerFn(castVote);
  const callRemind = useServerFn(remindPoll);
  const callDelete = useServerFn(deletePoll);
  const vote = useAction(
    () => callVote({ data: { pollId, ballot: Object.entries(ballot).map(([optionId, value]) => ({ optionId, value })) } }),
    { success: "Vote saved." },
  );
  const remind = useAction(() => callRemind({ data: { pollId } }), {
    success: (r) => (r.recipients === 0 ? "Everyone has voted." : `${r.sent} of ${r.recipients} reminder emails delivered.`),
  });
  const remove = useAction(() => callDelete({ data: { pollId } }), {
    onDone: () => void navigate({ to: "/g/$groupId/polls", params: { groupId } }),
  });

  const choose = (id: string, value: number) =>
    setBallot((b) => {
      if (poll.mode === "single") return { [id]: 1 };
      if (poll.mode === "multiple") {
        const next = { ...b };
        if (next[id]) delete next[id];
        else next[id] = 1;
        return next;
      }
      return { ...b, [id]: value };
    });
  const maxScore = Math.max(1, ...data.options.map((o) => o.score));
  const ranked = [...data.options].sort((a, b) => b.score - a.score);

  return (
    <article>
      <Link to="/g/$groupId/polls" params={{ groupId }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" aria-hidden /> All polls
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-mono">
            {data.closed ? "Voting closed" : poll.closes_at ? <>Closes <When iso={poll.closes_at} /></> : "Open"}
          </p>
          <h2 className="mt-1 text-3xl font-semibold">{poll.question}</h2>
        </div>
        {organizer || data.canDelete ? (
          <div className="flex flex-wrap gap-2">
            {organizer ? (
            <Button variant="outline" size="sm" disabled={remind.isPending || data.closed || data.waitingFor.length === 0} onClick={() => remind.mutate(undefined)}>
              <Mail className="h-4 w-4" aria-hidden /> Remind people who haven't voted
            </Button>
            ) : null}
            {data.canDelete ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (window.confirm("Delete this poll and all its votes?")) remove.mutate(undefined);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section className="rounded-lg border border-primary/30 bg-card p-5">
          <h3 className="text-lg font-semibold">{data.hasVoted ? "Your vote" : "Cast your vote"}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{modeHint[poll.mode]}</p>
          <ul className="mt-4 grid gap-2">
            {data.options.map((o) => (
              <li key={o.id} className="rounded-md border border-border p-3">
                {poll.mode === "preference" ? (
                  <fieldset disabled={data.closed}>
                    <legend className="font-medium">{o.label}</legend>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {levels.map((l) => (
                        <Button
                          key={l.value}
                          type="button"
                          size="sm"
                          variant={ballot[o.id] === l.value ? "default" : "outline"}
                          aria-pressed={ballot[o.id] === l.value}
                          onClick={() => choose(o.id, l.value)}
                        >
                          {l.label}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                ) : (
                  <button
                    type="button"
                    disabled={data.closed}
                    aria-pressed={!!ballot[o.id]}
                    onClick={() => choose(o.id, 1)}
                    className="flex w-full items-center gap-3 text-left font-medium"
                  >
                    <span
                      className={`h-4 w-4 shrink-0 border border-input ${poll.mode === "single" ? "rounded-full" : "rounded-sm"} ${ballot[o.id] ? "border-primary bg-primary" : ""}`}
                      aria-hidden
                    />
                    {o.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <Button className="mt-4" disabled={data.closed || vote.isPending || Object.keys(ballot).length === 0} onClick={() => vote.mutate(undefined)}>
            {vote.isPending ? "Saving…" : data.hasVoted ? "Update my vote" : "Save my vote"}
          </Button>
        </section>

        <section>
          <h3 className="text-lg font-semibold">Where the group stands</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.totalVoters} voted{data.waitingFor.length ? ` · waiting for ${data.waitingFor.join(", ")}` : " · everyone has voted"}
          </p>
          <ul className="mt-4 grid gap-3">
            {ranked.map((o) => (
              <li key={o.id}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{o.label}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {poll.mode === "preference" ? `${o.score} points · ${o.voters} interested` : `${o.voters} ${o.voters === 1 ? "vote" : "votes"}`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(o.score / maxScore) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}
