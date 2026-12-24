import { useServerFn } from "@tanstack/react-start";
import { Copy, Link2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { When } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { setJoinLink } from "@/lib/join.functions";

const copy = (link: string) =>
  navigator.clipboard.writeText(link).then(
    () => toast.success("Join link copied."),
    () => toast.message("Copy this link", { description: link }),
  );
const done = { create: "Join link created.", replace: "New join link made. The old one no longer works.", off: "Join link turned off." };

/** The permanent join link of a group, or of one event when `eventId` is given. Shown to organizers and the admin only. */
export function JoinLink({ groupId, eventId, link, endsAt }: { groupId: string; eventId?: string; link: string | null; endsAt?: number }) {
  const call = useServerFn(setJoinLink);
  const change = useAction(
    (action: "create" | "replace" | "off") => call({ data: { groupId, ...(eventId ? { eventId } : {}), action } }),
    { success: (r) => done[r.action] },
  );
  const over = endsAt !== undefined && Date.now() >= endsAt;
  const what = eventId ? "event" : "group";
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="flex items-center gap-2 text-lg font-semibold"><Link2 className="h-4 w-4" aria-hidden /> Join link for this {what}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Anyone who opens this link becomes a member of the group{eventId ? " and lands on this event" : ""}, so share it only with people you want in.
        Someone new confirms their email address first, so email must be set up on this installation.
        Organizers and the installation admin get an email each time someone joins with it.
        {endsAt !== undefined && !over ? <> It stops working on <When iso={new Date(endsAt).toISOString()} />, 2 days after the event.</> : null}
      </p>
      {over ? (
        <p className="mt-3 text-sm text-warn">This event was more than 2 days ago, so its join link no longer works.</p>
      ) : link ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input readOnly value={link} aria-label={`Join link for this ${what}`} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-1">
            <Button variant="outline" size="sm" className="h-9" onClick={() => void copy(link)}>
              <Copy className="h-4 w-4" aria-hidden /> Copy
            </Button>
            <Button
              variant="outline" size="sm" className="h-9" disabled={change.isPending}
              onClick={() => {
                if (window.confirm("Make a new link? The current one stops working for everyone you shared it with.")) change.mutate("replace");
              }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden /> Replace
            </Button>
            <Button
              variant="ghost" size="sm" className="h-9" disabled={change.isPending}
              onClick={() => {
                if (window.confirm("Turn the join link off? Nobody can join with it any more.")) change.mutate("off");
              }}
            >
              Turn off
            </Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3" variant="outline" disabled={change.isPending} onClick={() => change.mutate("create")}>
          <Link2 className="h-4 w-4" aria-hidden /> {change.isPending ? "Creating…" : "Create join link"}
        </Button>
      )}
    </div>
  );
}
