import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LinkedText } from "@/components/app/linked-text";

afterEach(cleanup);

describe("event details links", () => {
  it("makes pasted web links clickable and preserves text and line breaks", () => {
    const text = "Details: https://example.com/join?game=cs&party=1\nVisit www.example.org or http://192.168.1.2:3000.";
    const { container } = render(<LinkedText text={text} />);
    expect(container.textContent).toBe(text);
    expect(screen.getByRole("link", { name: "https://example.com/join?game=cs&party=1" }).getAttribute("href")).toBe("https://example.com/join?game=cs&party=1");
    expect(screen.getByRole("link", { name: "www.example.org" }).getAttribute("href")).toBe("https://www.example.org");
    expect(screen.getByRole("link", { name: "http://192.168.1.2:3000" }).getAttribute("rel")).toBe("noopener noreferrer");
  });
  it("leaves surrounding punctuation outside links and keeps balanced URL parentheses", () => {
    const text = "See (https://example.com/join), then https://example.org/Game_(edition).";
    const { container } = render(<LinkedText text={text} />);
    expect(container.textContent).toBe(text);
    expect(screen.getByRole("link", { name: "https://example.com/join" }).getAttribute("href")).toBe("https://example.com/join");
    expect(screen.getByRole("link", { name: "https://example.org/Game_(edition)" }).getAttribute("href")).toBe("https://example.org/Game_(edition)");
  });
  it("does not interpret HTML, unsafe schemes, invalid URLs or embedded credentials", () => {
    const text = '<script>alert(1)</script> javascript:alert(1) data:text/html,test https:// https://user:password@example.com';
    const { container } = render(<LinkedText text={text} />);
    expect(container.textContent).toBe(text);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.querySelector("script")).toBeNull();
  });
});