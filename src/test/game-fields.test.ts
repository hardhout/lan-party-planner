import { expect, it } from "vitest";
import { buyDownloadLink } from "@/lib/game-fields";

it("allows an omitted game link and trims complete store or download links", () => {
  expect(buyDownloadLink.parse("")).toBe("");
  expect(buyDownloadLink.parse(" https://store.steampowered.com/app/240/ ")).toBe("https://store.steampowered.com/app/240/");
  expect(buyDownloadLink.parse("http://lan.local/download/game.zip")).toBe("http://lan.local/download/game.zip");
});

it("rejects unsafe, incomplete and overlong game links", () => {
  for (const value of ["javascript:alert(1)", "data:text/html,test", "file:///game.zip", "store.example/game", "https://user:password@example.com/game", `https://example.com/${"x".repeat(2000)}`]) {
    expect(buyDownloadLink.safeParse(value).success).toBe(false);
  }
});