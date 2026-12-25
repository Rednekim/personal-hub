import { describe, expect, it } from "vitest";

import { isSupportedCurrency, normalizeCurrency } from "./currency";
import {
  formatIsoDate,
  formatLocalDateTime,
  formatMoney,
  formatMoneyCompact,
  formatMonthLabel,
  formatRelativeCountdown,
} from "./format";

describe("format utilities", () => {
  it("formats EUR by default with currency-aware locales and keeps CHF in Swiss locales", () => {
    const defaultEur = formatMoney(124050);
    expect(defaultEur).toContain("€");

    const enEur = formatMoney(124050, "EUR", "en");
    const itEur = formatMoney(124050, "EUR", "it");
    expect(enEur).toContain("€");
    expect(itEur).toContain("€");

    const enChf = formatMoney(124050, "CHF", "en");
    const itChf = formatMoney(124050, "CHF", "it");
    expect(enChf).toContain("CHF");
    expect(enChf).toContain("240.50");
    expect(itChf).toContain("CHF");
    expect(itChf).toContain("240.50");

    expect(formatMoney(1000, "USD", "en")).toContain("$");
    expect(formatMoney(1000, "USD", "it")).toContain("10,00");
    expect(normalizeCurrency("  usd ")).toBe("USD");
    expect(normalizeCurrency("invalid")).toBe("EUR");
    expect(normalizeCurrency(null)).toBe("EUR");
    expect(isSupportedCurrency("eur")).toBe(true);
    expect(isSupportedCurrency("JPY")).toBe(false);
  });

  it("formats compact chart axis labels without overflowing", () => {
    expect(formatMoneyCompact(146000)).toBe("EUR 1.5k");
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

  it("formats local dates and 24-hour times in English and Italian", () => {
    const localDate = new Date(2026, 11, 25, 9, 5, 0, 0);
    expect(formatLocalDateTime(localDate, "en")).toEqual({
      dateLabel: "25 Dec 2026",
      timeLabel: "09:05",
      shortDateLabel: "25 Dec",
    });
    expect(formatLocalDateTime(localDate, "it")).toEqual({
      dateLabel: "25 dic 2026",
      timeLabel: "09:05",
      shortDateLabel: "25 dic",
    });
    expect(formatLocalDateTime("not-a-date", "en").dateLabel).toBe("Invalid date");
  });
});
