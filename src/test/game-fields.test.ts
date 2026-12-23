import { describe, expect, it } from "vitest";
import { buyDownloadLink, genreList, linkMissing, maxPlayers, tooManyPlayers } from "@/lib/game-fields";
import { genreTags } from "@/lib/game-lookup";
import { filesWithGame } from "@/lib/permissions";

it("trims complete store or download links", () => {
  expect(buyDownloadLink.parse(" https://store.steampowered.com/app/240/ ")).toBe("https://store.steampowered.com/app/240/");
  expect(buyDownloadLink.parse("http://lan.local/download/game.zip")).toBe("http://lan.local/download/game.zip");
});

it("rejects unsafe, incomplete and overlong game links", () => {
  for (const value of ["javascript:alert(1)", "data:text/html,test", "file:///game.zip", "store.example/game", "https://user:pw@example.com/game", `https://example.com/${"x".repeat(2000)}`]) {
    expect(buyDownloadLink.safeParse(value).success).toBe(false);
  }
});

it("requires a buy or download link unless a file is attached to the game", () => {
  expect(linkMissing("", 0)).toBe(true);
  expect(linkMissing("  ", 0)).toBe(true);
  expect(linkMissing("", 1)).toBe(false);
  expect(linkMissing("https://example.com/game", 0)).toBe(false);
});

it("requires a maximum number of players of at least one", () => {
  expect(maxPlayers.parse(16)).toBe(16);
  for (const value of [null, undefined, 0, -1, 2.5]) expect(maxPlayers.safeParse(value).success).toBe(false);
});

describe("genres", () => {
  it("holds several genres picked from the list", () => {
    expect(genreList.parse(["FPS", "Co-op"])).toBe("FPS, Co-op");
    expect(genreList.parse(["FPS", "FPS"])).toBe("FPS");
    expect(genreList.parse([])).toBe("");
  });
  it("refuses genres that are not on the list", () => {
    expect(genreList.safeParse(["FPS", "Tactical shooter"]).success).toBe(false);
  });
  it("reads genres saved as text, keeping only the ones on the list", () => {
    expect(genreTags("fps, Tactical shooter, Co-op, Massively Multiplayer")).toEqual(["FPS", "Co-op", "MMO"]);
    expect(genreList.parse("RTS, Strategy")).toBe("RTS, Strategy");
  });
});

it("warns when Going and Maybe together are more than a game's maximum players", () => {
  expect(tooManyPlayers(8, 6, 2)).toBeNull();
  expect(tooManyPlayers(8, 6, 3)).toBe(9);
  expect(tooManyPlayers(8, 0, 9)).toBe(9);
  expect(tooManyPlayers(null, 50, 50)).toBeNull();
});

it("brings a game's files along only for people who may add files to the group", () => {
  expect(filesWithGame("apply", "apply")).toBe(true);
  expect(filesWithGame("apply", "propose")).toBe(false);
  expect(filesWithGame("apply", "refuse")).toBe(false);
  expect(filesWithGame("propose", "propose")).toBe(true);
  expect(filesWithGame("propose", "refuse")).toBe(false);
});
