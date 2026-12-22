import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Field, fromLocalInput, str } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { createPoll } from "@/lib/polls.functions";
import { SENT_FOR_APPROVAL } from "./proposals";
import { gamesQuery } from "@/lib/queries";
import type { PollMode } from "@/lib/rules";

export function PollDialog(props: { groupId: string; eventId?: string; trigger: React.ReactNode; onCreated?: (id: string) => void }) {
  const { groupId } = props;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PollMode>("preference");
  const [options, setOptions] = useState("");
  const games = useQuery({ ...gamesQuery(groupId), enabled: open });
  const call = useServerFn(createPoll);
  type Input = NonNullable<Parameters<typeof call>[0]>["data"];
  const create = useAction((d: Input) => call({ data: d }), {
    success: (r) => (r.pending ? SENT_FOR_APPROVAL : "Poll created."),
    onDone: (r) => {
      setOpen(false);
      setOptions("");
      if (r.id) props.onCreated?.(r.id);
    },
  });
  const lines = options.split("\n").map((l) => l.trim()).filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{props.trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New poll</DialogTitle>
          <DialogDescription>Ask the group to decide on games, a date, food or anything else.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({
              groupId, eventId: props.eventId ?? null, question: str(f.get("question")), mode,
              closesAt: fromLocalInput(f.get("closesAt")), options: lines, notify: f.get("notify") === "on",
            });
          }}
        >
          <Field label="Question">
            <Input name="question" required maxLength={200} placeholder="Which games should we play?" />
          </Field>
          <Field label="How people vote">
            <Select value={mode} onValueChange={(v) => setMode(v as PollMode)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="preference">Rate every choice (definitely / would join / not interested)</SelectItem>
                <SelectItem value="multiple">Pick any number of choices</SelectItem>
                <SelectItem value="single">Pick exactly one choice</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Choices" hint="One per line, at least two.">
            <Textarea value={options} onChange={(e) => setOptions(e.target.value)} rows={6} />
          </Field>
          {games.data && games.data.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => setOptions([...new Set([...lines, ...games.data.map((g) => g.name)])].join("\n"))}
            >
              Add all games from the library
            </Button>
          ) : null}
          <Field label="Voting closes (optional)" hint="People who haven't voted get one reminder in the day before this.">
            <Input name="closesAt" type="datetime-local" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="notify" defaultChecked /> Email everyone in the group a link to vote
          </label>
          <Button type="submit" disabled={create.isPending || lines.length < 2}>
            {create.isPending ? "Creating…" : "Create poll"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
