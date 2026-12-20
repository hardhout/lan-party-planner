import { describe, expect, it } from "vitest";
import { eventLink, invitationImage, MAX_INVITATION_BYTES } from "@/lib/event-fields";

describe("event extras", () => {
  it("allows optional voice and messenger links, and complete web links", () => {
    for (const value of ["", "https://discord.gg/example", "https://chat.whatsapp.com/example", "http://voice.local/channel"]) {
      expect(eventLink.safeParse(value).success).toBe(true);
    }
    for (const value of ["javascript:alert(1)", "data:text/html,test", "not a link", "https://user:password@example.com"]) {
      expect(eventLink.safeParse(value).success).toBe(false);
    }
  });
  it("allows a local invitation image or no image, but rejects remote or executable content", () => {
    expect(invitationImage.safeParse("").success).toBe(true);
    expect(invitationImage.safeParse("data:image/png;base64," + btoa("\x89PNG\r\n\x1a\nexample")).success).toBe(true);
    for (const value of ["https://example.com/image.png", "data:image/svg+xml;base64," + btoa("<svg/>"), "data:image/png;base64," + btoa("not an image")]) {
      expect(invitationImage.safeParse(value).success).toBe(false);
    }
  });
  it("limits uploaded images to 2 MB", () => {
    const image = "\x89PNG\r\n\x1a\n" + "x".repeat(MAX_INVITATION_BYTES - 8);
    expect(invitationImage.safeParse("data:image/png;base64," + btoa(image)).success).toBe(true);
    expect(invitationImage.safeParse("data:image/png;base64," + btoa(image + "x")).success).toBe(false);
  });
});