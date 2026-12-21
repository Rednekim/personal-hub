import { describe, expect, it } from "vitest";

import { resolveAccountTab } from "./tabs";

describe("resolveAccountTab", () => {
  it("returns matching valid tab keys", () => {
    expect(resolveAccountTab("preferences")).toBe("preferences");
    expect(resolveAccountTab("security")).toBe("security");
    expect(resolveAccountTab("data")).toBe("data");
  });

  it("defaults to preferences for unknown or empty values", () => {
    expect(resolveAccountTab(undefined)).toBe("preferences");
    expect(resolveAccountTab(null)).toBe("preferences");
    expect(resolveAccountTab("")).toBe("preferences");
    expect(resolveAccountTab("billing")).toBe("preferences");
  });
});
