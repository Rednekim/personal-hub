import { describe, expect, it } from "vitest";

import { resolveSafeRedirect } from "./redirect";

describe("resolveSafeRedirect", () => {
  it("allows relative app paths with query strings", () => {
    expect(resolveSafeRedirect("/reminders?tab=upcoming")).toBe("/reminders?tab=upcoming");
    expect(resolveSafeRedirect("/expenses")).toBe("/expenses");
  });

  it("rejects protocol-relative, backslash, and external URLs", () => {
    expect(resolveSafeRedirect("//evil.com")).toBe("/expenses");
    expect(resolveSafeRedirect("/\\evil.com")).toBe("/expenses");
    expect(resolveSafeRedirect("https://evil.com/phish")).toBe("/expenses");
    expect(resolveSafeRedirect(undefined)).toBe("/expenses");
  });
});
