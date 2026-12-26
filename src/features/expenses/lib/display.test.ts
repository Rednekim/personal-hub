import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n";

import { getCategoryLabel } from "./display";

describe("src/features/expenses/lib/display", () => {
  it("resolves known categories and falls back cleanly for unknown labels", () => {
    const itLabels = getDictionary("it").categories;
    expect(getCategoryLabel("Groceries", itLabels)).toBe(itLabels.Groceries);
    expect(getCategoryLabel("UnknownCustom", itLabels)).toBe("UnknownCustom");
    expect(getCategoryLabel("toString", itLabels)).toBe("toString");
  });
});
