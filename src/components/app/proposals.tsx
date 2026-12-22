import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { When } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { setMemberPermissions } from "@/lib/groups.functions";
import { AREAS, areaHint, areaLabel, MODES, modeLabel, type Area, type Mode, type Permissions } from "@/lib/permissions";
import { decideProposal, withdrawProposal } from "@/lib/proposals.functions";
import { proposalsQuery } from "@/lib/queries";

export const SENT_FOR_APPROVAL = "Sent to an organizer for approval.";

type Item = {
  id: string; title: string; details: [string, string][]; change: boolean; status: "pending" | "declined";
  reply: string; createdAt: string; by: string; mine: boolean;
};

/** What members added that waits for approval: organizers decide here, members follow their own. */
export function Proposals({ groupId, area }: { groupId: string; area: Area }) {
  const { data } = useQuery(proposalsQuery(groupId, area));
  if (!data || data.items.length === 0) return null;
  const title = data.organizer ? "Waiting for your approval" : "Your suggestions";
  return (
    <div role="group" aria-label={title} className="mb-6 rounded-lg border border-warn/40 bg-card p-4">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {data.organizer ? "Only organizers and the person who sent it can see these until you approve." : "The rest of the group sees these once an organizer approves."}
      </p>
      <ul className="mt-3 grid gap-3">
        {data.items.map((item) => <ProposalRow key={item.id} groupId={groupId} item={item} organizer={data.organizer} />)}
      </ul>
    </div>
  );
}

function ProposalRow({ groupId, item, organizer }: { groupId: string; item: Item; organizer: boolean }) {
  const [reply, setReply] = useState("");
  const callDecide = useServerFn(decideProposal);
  const callWithdraw = useServerFn(withdrawProposal);
  const decide = useAction((approve: boolean) => callDecide({ data: { groupId, id: item.id, approve, reply } }), {
    success: (_r) => "Done. They've been told.",
  });
  const withdraw = useAction(() => callWithdraw({ data: { groupId, id: item.id } }));
  const review = organizer && item.status === "pending";
  return (
    <li className="rounded-md border border-border bg-surface/60 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{item.title}</p>
          <p className="text-sm text-muted-foreground">
            {item.change ? "Change" : "New"}{organizer ? ` · from ${item.by}` : ""} · <When iso={item.createdAt} dateOnly />
          </p>
        </div>
        <Badge variant="outline" className={item.status === "pending" ? "border-warn/60 text-warn" : ""}>
          {item.status === "pending" ? "Waiting" : "Declined"}
        </Badge>
      </div>
      {item.details.length > 0 ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-primary">Show details</summary>
          <dl className="mt-2 grid gap-1.5">
            {item.details.map(([label, value]) => (
              <div key={label}>
                <dt className="label-mono">{label}</dt>
                <dd className="whitespace-pre-wrap break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {!review && item.reply ? <p className="mt-2 whitespace-pre-wrap break-words text-sm">Organizer's message: {item.reply}</p> : null}
      {review ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            className="min-w-0 flex-1 basis-56" maxLength={1000} placeholder="Message for them (optional)"
            aria-label={`Message about ${item.title}`} value={reply} onChange={(e) => setReply(e.target.value)}
          />
          <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate(true)}>Approve<span className="sr-only"> {item.title}</span></Button>
          <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate(false)}>Decline<span className="sr-only"> {item.title}</span></Button>
        </div>
      ) : item.mine ? (
        <Button className="mt-3" size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}>
          {item.status === "pending" ? "Withdraw" : "Dismiss"}<span className="sr-only"> {item.title}</span>
        </Button>
      ) : null}
    </li>
  );
}

/** Organizers choose per kind of content whether members may add it, and whether it needs approval. */
export function MemberPermissions({ groupId, permissions }: { groupId: string; permissions: Permissions }) {
  const call = useServerFn(setMemberPermissions);
  const save = useAction((d: { area: Area; mode: Mode }) => call({ data: { groupId, ...d } }), { success: "Saved." });
  return (
    <div>
      <h2 className="text-xl font-semibold">What members can add</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Members can change only what they added themselves. With approval, what they add stays hidden from the group until an organizer approves it.
      </p>
      <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">
        {AREAS.map((area) => (
          <li key={area} className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="min-w-0">
              <p className="font-medium">{areaLabel[area]}</p>
              <p className="text-sm text-muted-foreground">{areaHint[area]}</p>
            </div>
            <Select value={permissions[area]} disabled={save.isPending} onValueChange={(v) => save.mutate({ area, mode: v as Mode })}>
              <SelectTrigger className="w-full" aria-label={`Who can add ${areaLabel[area].toLowerCase()}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {MODES.map((m) => <SelectItem key={m} value={m}>{modeLabel[m]}</SelectItem>)}
              </SelectContent>
            </Select>
          </li>
        ))}
      </ul>
    </div>
  );
}
