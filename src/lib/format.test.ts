import { describe, expect, it } from "vitest";

import {
  formatIsoDate,
  formatMoney,
  formatMoneyCompact,
  formatMonthLabel,
  formatRelativeCountdown,
} from "./format";

describe("format utilities", () => {
  it("formats currency amounts with de-CH and it-CH tabular formatting", () => {
    const enFormatted = formatMoney(124050, "CHF", "en");
    const itFormatted = formatMoney(124050, "CHF", "it");
    expect(enFormatted).toContain("CHF");
    expect(enFormatted).toContain("240.50");
    expect(itFormatted).toContain("CHF");
    expect(itFormatted).toContain("240.50");
  });

  it("formats compact chart axis labels without overflowing", () => {
    expect(formatMoneyCompact(146000, "CHF")).toBe("CHF 1.5k");
    expect(formatMoneyCompact(8500, "EUR")).toBe("EUR 85");
  });

  it("formats ISO dates and month keys in English and Italian", () => {
    expect(formatIsoDate("2027-05-20", "en")).toBe("20 May 2027");
    expect(formatIsoDate("2027-05-20", "it")).toBe("20 mag 2027");
    expect(formatMonthLabel("2026-10", "en")).toBe("Oct 2026");
    expect(formatMonthLabel("2026-10", "it")).toBe("ott 2026");
  });

  it("computes clear countdown strings in English and Italian", () => {
    const now = new Date("2026-12-17T12:00:00.000Z");
    expect(formatRelativeCountdown(new Date("2026-12-17T12:00:00.000Z"), now, "en")).toBe(
      "Due today",
    );
    expect(formatRelativeCountdown(new Date("2026-12-17T12:00:00.000Z"), now, "it")).toBe(
      "Scade oggi",
    );
    expect(formatRelativeCountdown(new Date("2026-12-19T12:00:00.000Z"), now, "it")).toBe(
      "Tra 2 giorni",
    );
    expect(formatRelativeCountdown(new Date("2026-12-14T12:00:00.000Z"), now, "it")).toBe(
      "Scaduto da 3 giorni",
    );
  });
});
