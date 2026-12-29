import { describe, expect, it } from "vitest";

import { parseAmountCents } from "./amount";

describe("parseAmountCents", () => {
  it.each([
    ["12", 1_200],
    ["1234", 123_400],
    ["12,50", 1_250],
    ["12.50", 1_250],
    ["1.234,50", 123_450],
    ["1,234.50", 123_450],
    ["1'234.50", 123_450],
    ["1 234,5", 123_450],
  ])("reads %s", (input, cents) => {
    expect(parseAmountCents(input)).toBe(cents);
  });

  it.each([
    "1.234",
    "1,234",
    "1.234,567",
    "12,345,6",
    "1.234.567",
    "12.34,50",
    "0",
    "-5",
    "abc",
    "",
  ])("rejects %s", (input) => {
    expect(parseAmountCents(input)).toBeNull();
  });
});
