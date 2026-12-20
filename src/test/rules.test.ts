import { describe, expect, it } from "vitest";
import { nonResponders, tallyPoll, validBallot } from "@/lib/rules";

describe("reminders", () => {
  it("target only people who have not answered", () => {
    const members = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(nonResponders(members, ["b"]).map((m) => m.id)).toEqual(["a", "c"]);
  });
});

describe("polls", () => {
  it("weigh 'definitely' above 'would join' and ignore 'not interested'", () => {
    const t = tallyPoll(
      [{ id: "cs" }, { id: "bf" }],
      [
        { option_id: "cs", value: 2 },
        { option_id: "cs", value: 1 },
        { option_id: "bf", value: 0 },
        { option_id: "bf", value: 1 },
      ],
    );
    expect(t["cs"]).toEqual({ score: 3, voters: 2 });
    expect(t["bf"]).toEqual({ score: 1, voters: 1 });
  });
  it("allow one choice only in single-choice polls", () => {
    expect(validBallot("single", [{ optionId: "a", value: 1 }])).toBe(true);
    expect(
      validBallot("single", [
        { optionId: "a", value: 1 },
        { optionId: "b", value: 1 },
      ]),
    ).toBe(false);
  });
});
