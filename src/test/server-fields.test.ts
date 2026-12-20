import { describe, expect, it } from "vitest";
import { canRequestAccess, needsNetwork, serverAddress } from "@/lib/server-fields";

describe("network access requests", () => {
  it("lets a member ask once, and again only after being declined", () => {
    expect(canRequestAccess(true, null)).toBe(true);
    expect(canRequestAccess(true, "pending")).toBe(false);
    expect(canRequestAccess(true, "approved")).toBe(false);
    expect(canRequestAccess(true, "declined")).toBe(true);
  });
  it("allows no requests while the group has no network set up", () => {
    expect(canRequestAccess(false, null)).toBe(false);
    expect(canRequestAccess(false, "declined")).toBe(false);
  });
});

describe("needing the network", () => {
  const openServer = { reach: "internet" };
  it("is needed when a game is marked, even without a server", () => {
    expect(needsNetwork([{ needs_network: 1 }, { needs_network: 0 }], [])).toBe(true);
  });
  it("is needed when a server is only reachable through the network", () => {
    expect(needsNetwork([{ needs_network: 0 }], [openServer, { reach: "network" }])).toBe(true);
  });
  it("is not needed for ordinary games on internet servers", () => {
    expect(needsNetwork([{ needs_network: 0 }], [openServer])).toBe(false);
    expect(needsNetwork([], [])).toBe(false);
  });
});

describe("server address", () => {
  it("accepts host names and IP addresses with an optional port", () => {
    for (const ok of ["play.example.com:27015", "192.168.1.20", " 100.64.0.7:5425 ", "[fd00::1]:27015"]) {
      expect(serverAddress.safeParse(ok).success).toBe(true);
    }
    expect(serverAddress.parse(" 100.64.0.7:5425 ")).toBe("100.64.0.7:5425");
  });
  it("rejects empty addresses and addresses with spaces", () => {
    expect(serverAddress.safeParse("   ").success).toBe(false);
    expect(serverAddress.safeParse("my server 27015").success).toBe(false);
  });
});
