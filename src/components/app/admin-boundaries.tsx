import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function AdminError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-xl font-semibold">This admin screen could not load</h2>
      <p className="mt-2 text-sm text-muted-foreground">Try again or return to the overview.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => void router.invalidate().then(() => reset())}>Try again</Button>
        <Button asChild variant="outline"><Link to="/admin">Admin overview</Link></Button>
      </div>
    </section>
  );
}

export function AdminNotFound() {
  return (
    <section>
      <h2 className="text-xl font-semibold">Admin screen not found</h2>
      <Button asChild variant="outline" className="mt-4"><Link to="/admin">Admin overview</Link></Button>
    </section>
  );
}
