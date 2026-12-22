import type { ReactNode } from "react";
import { useHydrated } from "@tanstack/react-router";
import { Label } from "@/components/ui/label";
import { appCommit, appVersionLabel } from "@/lib/version";

export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return <img src="/favicon.svg" alt="" className={className} />;
}

export function AppVersion({ className = "" }: { className?: string }) {
  return (
    <span className={className} title={appCommit ? `Commit ${appCommit}` : "Version supplied when the image was built"}>
      {appVersionLabel}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <Label className="flex flex-col items-start gap-1.5">
      <span>{label}</span>
      {children}
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </Label>
  );
}

/** Shows a moment in the visitor's own time zone once the page is interactive. */
export function When({ iso, dateOnly = false }: { iso: string; dateOnly?: boolean }) {
  const hydrated = useHydrated();
  const text = new Date(iso).toLocaleString("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
    ...(dateOnly ? {} : { hour: "2-digit", minute: "2-digit" }),
    ...(hydrated ? {} : { timeZone: "UTC" }),
  });
  return <time dateTime={iso}>{text}</time>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-surface/60 px-6 py-10 text-center">
      <p className="font-display text-lg">{title}</p>
      {children ? <div className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function AuthShell({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-lg font-semibold">LAN Party Planner</span>
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-xl sm:p-8">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {lead ? <p className="mt-2 text-sm text-muted-foreground">{lead}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          This app uses one essential cookie only to keep you signed in. No tracking or third-party cookies.
        </p>
        <AppVersion className="mt-1.5 block text-center text-xs text-muted-foreground" />
      </div>
    </main>
  );
}

/** Local date-time input value <-> ISO helpers. */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromLocalInput = (v: FormDataEntryValue | null) =>
  typeof v === "string" && v ? new Date(v).toISOString() : null;
export const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
export const numOrNull = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? Number(v) : null);
