import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it.each([
    ["/admin", "/_authenticated/admin/"],
    ["/admin/settings", "/_authenticated/admin/settings"],
    ["/admin/groups", "/_authenticated/admin/groups"],
    ["/admin/games", "/_authenticated/admin/games"],
    ["/admin/files", "/_authenticated/admin/files"],
    ["/admin/emails", "/_authenticated/admin/emails"],
  ])("matches the dedicated admin screen %s", (path, routeId) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes(path);
    expect(matches.at(-1)?.routeId).toBe(routeId);
    expect(matches.some((match) => match.routeId === "/_authenticated/admin")).toBe(true);
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
