import { describe, expect, it } from "vitest";
import { attachment, byteRange, cleanFileName, DEFAULT_MAX_UPLOAD_GB, formatBytes, uploadLimitBytes } from "@/lib/file-fields";
import { contribution } from "@/lib/permissions";

const GB = 1024 ** 3;

describe("shared files", () => {
  it("follows the same member settings as the other sections", () => {
    expect(contribution("member", "off", "m")).toBe("refuse");
    expect(contribution("member", "review", "m")).toBe("propose");
    expect(contribution("member", "open", "m")).toBe("apply");
  });
  it("lets organizers change any description and members only their own, with the group's approval setting", () => {
    expect(contribution("organizer", "off", "o", "m")).toBe("apply");
    expect(contribution("member", "open", "m", "m")).toBe("apply");
    expect(contribution("member", "review", "m", "m")).toBe("propose");
    expect(contribution("member", "open", "m", "someone-else")).toBe("refuse");
    expect(contribution("member", "open", "m", null)).toBe("refuse");
    expect(contribution("member", "off", "m", "m")).toBe("refuse");
  });
  it("accepts 20 GB per file unless the installation sets its own limit", () => {
    expect(DEFAULT_MAX_UPLOAD_GB).toBe(20);
    expect(uploadLimitBytes(undefined)).toBe(20 * GB);
    expect(uploadLimitBytes("")).toBe(20 * GB);
    expect(uploadLimitBytes("nonsense")).toBe(20 * GB);
    expect(uploadLimitBytes("-3")).toBe(20 * GB);
    expect(uploadLimitBytes("50")).toBe(50 * GB);
    expect(uploadLimitBytes("0.5")).toBe(GB / 2);
  });
  it("keeps only the file's own name", () => {
    expect(cleanFileName("C:\\Games\\cs-source.zip")).toBe("cs-source.zip");
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName("  maps\u0000.zip ")).toBe("maps.zip");
    expect(cleanFileName("..")).toBe("");
    expect(cleanFileName("folder/")).toBe("");
    expect(cleanFileName("x".repeat(300)).length).toBe(200);
  });
  it("always offers the file as a download, with a safe name", () => {
    expect(attachment('vietcong "1.60" ü.zip')).toBe(`attachment; filename="vietcong _1.60_ _.zip"; filename*=UTF-8''vietcong%20%221.60%22%20%C3%BC.zip`);
  });
  it("lets an interrupted download continue from where it stopped", () => {
    expect(byteRange(null, 1000)).toBeNull();
    expect(byteRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(byteRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(byteRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(byteRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
    expect(byteRange("bytes=1000-", 1000)).toBe("invalid");
    expect(byteRange("bytes=0-1,5-9", 1000)).toBeNull();
  });
  it("shows sizes people can read", () => {
    expect(formatBytes(512)).toBe("512 bytes");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(20 * GB)).toBe("20.0 GB");
  });
});
