import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Field, fromLocalInput, str, toLocalInput } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { saveEvent } from "@/lib/events.functions";
import { invitationImage, MAX_INVITATION_BYTES } from "@/lib/event-fields";

type Existing = {
  id: string; title: string; description: string; kind: string; location: string;
  starts_at: string; ends_at: string | null; rsvp_deadline: string | null;
  invitation_image: string; voice_url: string; messenger_url: string;
};
type Kind = "physical" | "online" | "hybrid";

export function EventDialog(props: {
  groupId: string; event?: Existing; trigger: React.ReactNode; onSaved?: (id: string) => void;
}) {
  const { groupId, event } = props;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>((event?.kind as Kind | undefined) ?? "physical");
  const [image, setImage] = useState(event?.invitation_image ?? "");
  const [imageError, setImageError] = useState("");
  const [readingImage, setReadingImage] = useState(false);
  const reader = useRef<FileReader | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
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
    <Dialog open={open} onOpenChange={(next) => {
      reader.current?.abort();
      setReadingImage(false);
      setImageError("");
      if (next) {
        setKind((event?.kind as Kind | undefined) ?? "physical");
        setImage(event?.invitation_image ?? "");
      }
      setOpen(next);
    }}>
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
            if (readingImage || imageError) return;
            save.mutate({
              groupId, ...(event ? { id: event.id } : {}), title: str(f.get("title")),
              description: str(f.get("description")), kind, location: str(f.get("location")), startsAt,
              endsAt: fromLocalInput(f.get("endsAt")), rsvpDeadline: fromLocalInput(f.get("rsvpDeadline")),
              invitationImage: image, voiceUrl: str(f.get("voiceUrl")), messengerUrl: str(f.get("messengerUrl")),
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
          <Field label="Voice channel link (optional)" hint="Paste the full link to your voice channel or server.">
            <Input name="voiceUrl" type="url" maxLength={2000} defaultValue={event?.voice_url ?? ""} placeholder="https://…" />
          </Field>
          <Field label="Messenger group link (optional)" hint="Paste the full invitation link to your group chat.">
            <Input name="messengerUrl" type="url" maxLength={2000} defaultValue={event?.messenger_url ?? ""} placeholder="https://…" />
          </Field>
          <Field label="Invitation image (optional)" hint="PNG, JPEG, WebP or GIF, up to 5 MB. Stored inside this installation.">
            <Input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={save.isPending} onChange={(e) => {
              reader.current?.abort();
              setReadingImage(false);
              setImageError("");
              const file = e.currentTarget.files?.[0];
              if (!file) return;
              if (file.size > MAX_INVITATION_BYTES) {
                setImageError("Choose an image up to 5 MB.");
                e.currentTarget.value = "";
                return;
              }
              const nextReader = new FileReader();
              reader.current = nextReader;
              setReadingImage(true);
              nextReader.onload = () => {
                setReadingImage(false);
                const result = invitationImage.safeParse(nextReader.result);
                if (result.success) setImage(result.data);
                else setImageError("Choose a PNG, JPEG, WebP or GIF image up to 5 MB.");
              };
              nextReader.onerror = () => {
                setReadingImage(false);
                setImageError("This image could not be read. Please choose it again.");
              };
              nextReader.readAsDataURL(file);
            }} />
          </Field>
          {imageError ? <p role="alert" className="text-sm text-destructive">{imageError}</p> : null}
          {image ? <div className="grid gap-2">
            <div className="aspect-video overflow-hidden rounded-lg border bg-surface">
              <img src={image} alt="Invitation image preview" width={960} height={540} className="h-full w-full object-contain" />
            </div>
            <Button type="button" variant="outline" size="sm" disabled={save.isPending} onClick={() => {
              reader.current?.abort();
              setReadingImage(false);
              setImage("");
              setImageError("");
              if (fileInput.current) fileInput.current.value = "";
            }}>Remove image</Button>
          </div> : null}
          <Button type="submit" disabled={save.isPending || readingImage || !!imageError}>
            {save.isPending ? "Saving…" : event ? "Save changes" : "Create event"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
