import { describe, expect, it } from "vitest";

import { formatSessionDate, formatSessionIp, parseSessionDevice } from "./session-format";

describe("parseSessionDevice", () => {
  it("parses Chrome on Windows", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
    expect(parseSessionDevice(ua, "Unknown device")).toBe("Chrome on Windows");
  });

  it("parses Safari on iOS before macOS", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    expect(parseSessionDevice(ua, "Unknown device")).toBe("Safari on iOS");
  });

  it("parses Firefox on Linux", () => {
    const ua = "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0";
    expect(parseSessionDevice(ua, "Unknown device")).toBe("Firefox on Linux");
  });

  it("parses Edge on macOS", () => {
    const ua =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";
    expect(parseSessionDevice(ua, "Unknown device")).toBe("Edge on macOS");
  });

  it("falls back to unknownLabel for empty input", () => {
    expect(parseSessionDevice(null, "Unknown device")).toBe("Unknown device");
    expect(parseSessionDevice("   ", "Unknown device")).toBe("Unknown device");
  });

  it("truncates unrecognized long User-Agents", () => {
    const longUa = "CustomAgent/1.0 ".repeat(5).trim();
    const parsed = parseSessionDevice(longUa, "Unknown device");
    expect(parsed.endsWith("...")).toBe(true);
    expect(parsed.length).toBeLessThanOrEqual(48);
  });
});

describe("formatSessionIp", () => {
  it("normalizes IPv4 and IPv6 loopback addresses", () => {
    expect(formatSessionIp("127.0.0.1", "Localhost")).toBe("Localhost");
    expect(formatSessionIp("::1", "Localhost")).toBe("Localhost");
    expect(formatSessionIp("0000:0000:0000:0000:0000:0000:0000:0000", "Localhost")).toBe(
      "Localhost",
    );
  });

  it("preserves public IP addresses", () => {
    expect(formatSessionIp("203.0.113.42", "Localhost")).toBe("203.0.113.42");
  });

  it("returns null for empty IP", () => {
    expect(formatSessionIp(null, "Localhost")).toBeNull();
    expect(formatSessionIp("", "Localhost")).toBeNull();
  });
});

describe("formatSessionDate", () => {
  it("formats valid ISO dates in the active locale", () => {
    const formatted = formatSessionDate("2026-12-21T15:06:00.000Z", "en");
    expect(formatted).toContain("2026");
  });

  it("returns empty string for invalid dates", () => {
    expect(formatSessionDate("not-a-date", "en")).toBe("");
  });
});
