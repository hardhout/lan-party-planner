import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** A text field that offers common values but accepts anything typed. */
export function SuggestInput({
  value, onChange, options, ...props
}: {
  value: string; onChange: (v: string) => void; options: readonly string[];
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = value.trim().toLowerCase();
  const exact = options.some((o) => o.toLowerCase() === q);
  const shown = !q || exact ? options : options.filter((o) => o.toLowerCase().includes(q));
  const visible = open && shown.length > 0;
  const pick = (o: string) => {
    onChange(o);
    setOpen(false);
    setActive(-1);
  };

  return (
    <Popover open={visible} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          {...props}
          value={value}
          role="combobox"
          aria-expanded={visible}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (shown.length === 0) return;
              setOpen(true);
              setActive((a) => (e.key === "ArrowDown" ? (a + 1) % shown.length : (a <= 0 ? shown.length : a) - 1));
            } else if (e.key === "Enter" && visible) {
              const o = shown[active];
              if (o !== undefined) {
                e.preventDefault();
                pick(o);
              }
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="max-h-56 w-(--radix-popover-trigger-width) overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (e.target instanceof Element && e.target.getAttribute("aria-controls") === listId) e.preventDefault();
        }}
      >
        <ul id={listId} role="listbox">
          {shown.map((o, i) => (
            <li
              key={o}
              role="option"
              aria-selected={i === active}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground",
                i === active && "bg-accent text-accent-foreground",
              )}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {o}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
