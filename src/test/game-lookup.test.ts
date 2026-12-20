import { describe, expect, it } from "vitest";
import { fromSteam } from "@/lib/game-lookup";

describe("filling the game form from Steam", () => {
  it("takes name, genre, year, platforms and description from the store entry", () => {
    const info = fromSteam({
      name: "Counter-Strike: Source",
      short_description: "Award-winning teamplay &amp; <b>Source</b> technology.",
      genres: [{ description: "Action" }],
      categories: [{ description: "Multi-player" }, { description: "Steam Cloud" }],
      release_date: { date: "Nov 1, 2004" },
      platforms: { windows: true, mac: false, linux: true },
    });
    expect(info).toEqual({
      name: "Counter-Strike: Source",
      description: "Award-winning teamplay & Source technology.",
      genre: "Action",
      releaseYear: 2004,
      multiplayerType: "",
      platform: "Windows, Linux",
    });
  });

  it("reads LAN and internet play from the store categories", () => {
    const info = fromSteam({ name: "X", categories: [{ description: "LAN PvP" }, { description: "Online Co-op" }] });
    expect(info.multiplayerType).toBe("LAN, Internet");
    expect(info.releaseYear).toBeNull();
  });
});
