import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Field, fromLocalInput, str, toLocalInput } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { saveEvent } from "@/lib/events.functions";

type Existing = {
  id: string; title: string; description: string; kind: string; location: string;
  starts_at: string; ends_at: string | null; rsvp_deadline: string | null;
};
type Kind = "physical" | "online" | "hybrid";

export function EventDialog(props: {
  groupId: string; event?: Existing; trigger: React.ReactNode; onSaved?: (id: string) => void;
}) {
  const { groupId, event } = props;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>((event?.kind as Kind | undefined) ?? "physical");
  const call = useServerFn(saveEvent);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const save = useAction((d: Input) => call({ data: d }), {
    success: event ? "Event updated." : "Event created.",
    onDone: (r) => {
      setOpen(false);
      props.onSaved?.(r.id);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{props.trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{event ? "Edit event" : "Plan a LAN party"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const startsAt = fromLocalInput(f.get("startsAt"));
            if (!startsAt) return;
            save.mutate({
              groupId, ...(event ? { id: event.id } : {}), title: str(f.get("title")),
              description: str(f.get("description")), kind, location: str(f.get("location")), startsAt,
              endsAt: fromLocalInput(f.get("endsAt")), rsvpDeadline: fromLocalInput(f.get("rsvpDeadline")),
            });
          }}
        >
          <Field label="Title">
            <Input name="title" required maxLength={120} defaultValue={event?.title ?? ""} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type">
              <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="physical">In person</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="hybrid">In person and online</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Location">
              <Input name="location" maxLength={200} defaultValue={event?.location ?? ""} />
            </Field>
            <Field label="Starts">
              <Input name="startsAt" type="datetime-local" required defaultValue={toLocalInput(event?.starts_at ?? null)} />
            </Field>
            <Field label="Ends (optional)">
              <Input name="endsAt" type="datetime-local" defaultValue={toLocalInput(event?.ends_at ?? null)} />
            </Field>
          </div>
          <Field label="Answer by (optional)" hint="People who haven't answered get one reminder in the two days before this.">
            <Input name="rsvpDeadline" type="datetime-local" defaultValue={toLocalInput(event?.rsvp_deadline ?? null)} />
          </Field>
          <Field label="Details (optional)">
            <Textarea name="description" rows={4} maxLength={4000} defaultValue={event?.description ?? ""} />
          </Field>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : event ? "Save changes" : "Create event"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
