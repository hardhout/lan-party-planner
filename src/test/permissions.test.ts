import { describe, expect, it } from "vitest";
import { asMode, canRemove, contribution } from "@/lib/permissions";

describe("what members may add", () => {
  it("lets organizers save directly whatever the group's setting is", () => {
    for (const mode of ["off", "review", "open"] as const) {
      expect(contribution("organizer", mode, "org")).toBe("apply");
      expect(contribution("organizer", mode, "org", "someone-else")).toBe("apply");
    }
  });
  it("refuses members when the group keeps it to organizers", () => {
    expect(contribution("member", "off", "m")).toBe("refuse");
    expect(contribution("member", "off", "m", "m")).toBe("refuse");
  });
  it("holds what members add or change for approval when the group wants to vet it", () => {
    expect(contribution("member", "review", "m")).toBe("propose");
    expect(contribution("member", "review", "m", "m")).toBe("propose");
  });
  it("posts what members add or change straight away when no vetting is wanted", () => {
    expect(contribution("member", "open", "m")).toBe("apply");
    expect(contribution("member", "open", "m", "m")).toBe("apply");
  });
  it("never lets members change what someone else added", () => {
    expect(contribution("member", "open", "m", "other")).toBe("refuse");
    expect(contribution("member", "review", "m", "other")).toBe("refuse");
    expect(contribution("member", "open", "m", null)).toBe("refuse");
  });
  it("lets members remove only their own additions, and only without vetting", () => {
    expect(canRemove("member", "open", "m", "m")).toBe(true);
    expect(canRemove("member", "review", "m", "m")).toBe(false);
    expect(canRemove("member", "open", "m", "other")).toBe(false);
    expect(canRemove("member", "off", "m", "m")).toBe(false);
    expect(canRemove("organizer", "off", "org", "other")).toBe(true);
  });
  it("treats an unknown stored setting as organizers only", () => {
    expect(asMode("anything")).toBe("off");
    expect(asMode(undefined)).toBe("off");
  });
});
