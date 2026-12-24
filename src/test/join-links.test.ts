// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { joinLinkEndsAt, joinLinkOpen } from "@/lib/join-links";

const DAY = 24 * 60 * 60 * 1000;

describe("when an event's join link stops working", () => {
  const ended = { starts_at: "2026-03-06T18:00:00.000Z", ends_at: "2026-03-08T12:00:00.000Z" };
  it("works until 2 days after the event ends", () => {
    expect(joinLinkEndsAt(ended)).toBe(Date.parse("2026-03-10T12:00:00.000Z"));
    expect(joinLinkOpen(ended, Date.parse("2026-03-10T11:59:00.000Z"))).toBe(true);
    expect(joinLinkOpen(ended, Date.parse("2026-03-10T12:00:00.000Z"))).toBe(false);
  });
  it("counts from the start when the event has no end time", () => {
    expect(joinLinkEndsAt({ starts_at: ended.starts_at, ends_at: null })).toBe(Date.parse(ended.starts_at) + 2 * DAY);
  });
  it("never stops a group's own link", () => {
    expect(joinLinkOpen(null, Date.parse("2099-01-01T00:00:00.000Z"))).toBe(true);
  });
});

async function install() {
  const dir = mkdtempSync(join(tmpdir(), "lpp-join-"));
  const previous = process.env["DATA_DIR"];
  process.env["DATA_DIR"] = dir;
  vi.resetModules();
  const db = (await import("@/lib/db.server")).getDb();
  db.exec(`INSERT INTO users VALUES ('org', 'o@example.test', 'Org', NULL, 1, 't'), ('bo', 'b@example.test', 'Bo', NULL, 0, 't');
    INSERT INTO groups (id, name, created_by, created_at) VALUES ('g1', 'One', 'org', 't'), ('g2', 'Two', 'org', 't');
    INSERT INTO events (id, group_id, title, starts_at, ends_at, created_by, created_at)
      VALUES ('e1', 'g1', 'Spring LAN', '2026-03-06T18:00:00.000Z', '2026-03-08T12:00:00.000Z', 'org', 't');`);
  return {
    db,
    links: await import("@/lib/join.server"),
    close() {
      db.close();
      if (previous === undefined) delete process.env["DATA_DIR"];
      else process.env["DATA_DIR"] = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe("join links", () => {
  it("keeps one permanent link per group until it is replaced or turned off", async () => {
    const app = await install();
    try {
      const first = app.links.changeJoinLink("g1", null, "create", "org");
      expect(first).toBeTruthy();
      expect(app.links.changeJoinLink("g1", null, "create", "org")).toBe(first);
      expect(app.links.findJoinLink(first ?? "")?.groupId).toBe("g1");
      const second = app.links.changeJoinLink("g1", null, "replace", "org");
      expect(second).not.toBe(first);
      expect(app.links.findJoinLink(first ?? "")).toBeNull();
      expect(app.links.changeJoinLink("g1", null, "off", "org")).toBeNull();
      expect(app.links.findJoinLink(second ?? "")).toBeNull();
    } finally { app.close(); }
  });

  it("stops an event's link 2 days after the event, and refuses an event of another group", async () => {
    const app = await install();
    try {
      const token = app.links.changeJoinLink("g1", "e1", "create", "org") ?? "";
      expect(app.links.findJoinLink(token, Date.parse("2026-03-10T11:00:00.000Z"))?.eventTitle).toBe("Spring LAN");
      expect(app.links.findJoinLink(token, Date.parse("2026-03-10T13:00:00.000Z"))).toBeNull();
      expect(() => app.links.changeJoinLink("g2", "e1", "create", "org")).toThrow("Event not found.");
      // The group's own link is separate from the event's.
      expect(app.links.joinLinkToken("g1", null)).toBeNull();
    } finally { app.close(); }
  });

  it("keeps a new person waiting until they open their confirmation link, which works once", async () => {
    const app = await install();
    try {
      const signup = { joinToken: "join-token-1", email: "new@example.test", name: "New", passwordHash: "hash" };
      const token = app.links.startSignup(signup);
      expect(app.db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'new@example.test'").get()).toEqual({ n: 0 });
      expect(app.links.findSignup("some-other-token")).toBeNull();
      expect(app.links.findSignup(token)).toEqual(signup);
      expect(app.links.findSignup(token, true)).toEqual(signup);
      expect(app.links.findSignup(token)).toBeNull();
      expect(app.links.findSignup(app.links.startSignup(signup, -1))).toBeNull();
    } finally { app.close(); }
  });

  it("makes whoever uses the link a member, once", async () => {
    const app = await install();
    try {
      const token = app.links.changeJoinLink("g1", "e1", "create", "org") ?? "";
      const target = app.links.findJoinLink(token, Date.parse("2026-03-01T00:00:00.000Z"));
      if (!target) throw new Error("link missing");
      expect(app.links.joinThrough(target, "bo")).toBe(true);
      expect(app.links.joinThrough(target, "bo")).toBe(false);
      expect(app.db.prepare("SELECT role FROM memberships WHERE group_id = 'g1' AND user_id = 'bo'").get()).toEqual({ role: "member" });
    } finally { app.close(); }
  });
});
