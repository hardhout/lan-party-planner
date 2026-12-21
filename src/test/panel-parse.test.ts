import { describe, expect, it } from "vitest";
import { hostAddress, joinAddress, keepsSavedSecret, panelUrl } from "@/lib/panel-fields";
import { ampInstances, ampStatus, pterodactylServers, pterodactylStatus } from "@/lib/panels/parse";

const amp = [{
  FriendlyName: "Controller",
  AvailableInstances: [
    { InstanceID: "ads", InstanceName: "ADS01", FriendlyName: "ADS", Module: "ADS", Running: true, AppState: 20 },
    {
      InstanceID: "css", InstanceName: "CSS01", FriendlyName: "CS:S Match", Module: "srcds", Running: true, AppState: 20,
      ApplicationEndpoints: [
        { DisplayName: "SFTP Server", Endpoint: "0.0.0.0:2224" },
        { DisplayName: "Application Address", Endpoint: "0.0.0.0:27015" },
      ],
      Metrics: { "Active Users": { RawValue: 4, MaxValue: 16 } },
    },
    { InstanceID: "mc", InstanceName: "MC01", FriendlyName: "", Module: "Minecraft", Running: true, AppState: 10, ApplicationEndpoints: [{ DisplayName: "Minecraft Server Address", Endpoint: "0.0.0.0:25565" }] },
    { InstanceID: "vc", FriendlyName: "Vietcong", Module: "GenericModule", Running: false, AppState: 0, ApplicationEndpoints: [] },
  ],
}];

describe("AMP", () => {
  const found = ampInstances(amp);
  it("lists the game servers and leaves out AMP's own controller", () => {
    expect(found.map((i) => i.externalId)).toEqual(["css", "mc", "vc"]);
  });
  it("uses the game's port, never the file-transfer port, and shows who is playing", () => {
    expect(found[0]).toEqual({ externalId: "css", name: "CS:S Match", port: 27015, status: "online", players: "4/16" });
  });
  it("falls back to the instance name and marks a starting server as not ready", () => {
    expect(found[1]).toMatchObject({ name: "MC01", port: 25565, status: "maintenance", players: "" });
  });
  it("shows a stopped server as offline, with no port when AMP gives none", () => {
    expect(found[2]).toMatchObject({ port: null, status: "offline" });
  });
  it("treats a sleeping server as online and a failed one as offline", () => {
    expect(ampStatus(true, 50)).toBe("online");
    expect(ampStatus(true, 100)).toBe("offline");
    expect(ampStatus(false, 20)).toBe("offline");
  });
  it("refuses an answer that is not a list", () => {
    expect(() => ampInstances({ Title: "Unauthorized Access" })).toThrow();
  });
});

describe("Pterodactyl", () => {
  const list = {
    data: [
      { attributes: { identifier: "1a7ce997", name: "Valheim", relationships: { allocations: { data: [
        { attributes: { port: 2457, is_default: false } }, { attributes: { port: 2456, is_default: true } },
      ] } } } },
      { attributes: { identifier: "d3aac109", name: "Rust", is_suspended: true } },
    ],
  };
  it("lists servers with their main port", () => {
    expect(pterodactylServers(list)).toEqual([
      { identifier: "1a7ce997", name: "Valheim", port: 2456, blocked: false },
      { identifier: "d3aac109", name: "Rust", port: null, blocked: true },
    ]);
  });
  it("maps the power state to a status", () => {
    expect(pterodactylStatus("running", false)).toBe("online");
    expect(pterodactylStatus("starting", false)).toBe("maintenance");
    expect(pterodactylStatus("offline", false)).toBe("offline");
    expect(pterodactylStatus(null, false)).toBe("offline");
    expect(pterodactylStatus("running", true)).toBe("maintenance");
  });
});

describe("addresses", () => {
  it("adds each server's port to the address players connect to", () => {
    expect(joinAddress("play.example.com", 27015)).toBe("play.example.com:27015");
    expect(joinAddress("fd00::1", 27015)).toBe("[fd00::1]:27015");
    expect(joinAddress("10.0.0.5", null)).toBe("10.0.0.5");
  });
  it("accepts a host name or IP address only for players", () => {
    expect(hostAddress.safeParse("play.example.com").success).toBe(true);
    expect(hostAddress.safeParse("192.168.1.50").success).toBe(true);
    expect(hostAddress.safeParse("http://play.example.com").success).toBe(false);
    expect(hostAddress.safeParse("play.example.com:27015").success).toBe(false);
  });
  it("accepts only web addresses without sign-in details for the panel", () => {
    expect(panelUrl.parse("http://192.168.1.50:8080/")).toBe("http://192.168.1.50:8080");
    expect(panelUrl.safeParse("").success).toBe(false);
    expect(panelUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(panelUrl.safeParse("https://user:pw@panel.example.com").success).toBe(false);
  });
});

describe("saved panel sign-in details", () => {
  const saved = { panel: "amp", panel_url: "http://192.168.1.50:8080", panel_user: "viewer" };
  const same = { panel: "amp", panelUrl: "http://192.168.1.50:8080/", panelUser: "viewer" };
  it("are reused only for the same panel, address and account", () => {
    expect(keepsSavedSecret(saved, same)).toBe(true);
    expect(keepsSavedSecret(saved, { ...same, panelUrl: "http://evil.example.com" })).toBe(false);
    expect(keepsSavedSecret(saved, { ...same, panelUrl: "http://192.168.1.50:8081" })).toBe(false);
    expect(keepsSavedSecret(saved, { ...same, panel: "pterodactyl" })).toBe(false);
    expect(keepsSavedSecret(saved, { ...same, panelUser: "admin" })).toBe(false);
  });
});
