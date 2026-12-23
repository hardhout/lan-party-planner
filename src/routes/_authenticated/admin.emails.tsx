import { AdminError, AdminNotFound } from "@/components/app/admin-boundaries";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { When } from "@/components/app/bits";
import { Badge } from "@/components/ui/badge";
import { pageHead } from "@/lib/head";
import { adminQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/admin/emails")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  head: () => pageHead("Email history", "Review recent email delivery attempts for LAN Party Planner."),
  errorComponent: AdminError,
  notFoundComponent: AdminNotFound,
  component: AdminPage,
});

const statusLabel: Record<string, string> = { sent: "Sent", failed: "Failed", not_configured: "Not sent" };

function AdminPage() {
  const { data } = useSuspenseQuery(adminQuery);
  return (
    <section className="min-w-0">
      <h2 className="text-2xl font-semibold">Email history</h2>
      {data.outbox.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nothing has been sent yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card">
          {data.outbox.map((m) => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{m.subject}</p>
                <p className="truncate text-muted-foreground">
                  {m.to_email} · <When iso={m.created_at} />
                  {m.error ? ` · ${m.error}` : ""}
                </p>
              </div>
              <Badge variant={m.status === "sent" ? "secondary" : m.status === "failed" ? "destructive" : "outline"}>
                {statusLabel[m.status] ?? m.status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
