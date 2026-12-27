import { describe, expect, it } from "vitest";

import { isSupportedCurrency, normalizeCurrency } from "./currency";
import {
  formatFxRateLabel,
  formatIsoDate,
  formatLocalDateTime,
  formatMoney,
  formatMoneyCompact,
  formatMonthLabel,
  formatRelativeCountdown,
} from "./format";

describe("format utilities", () => {
  it("formats EUR, CHF, USD, and GBP with consistent locale separators per UI language", () => {
    const defaultEur = formatMoney(124050);
    expect(defaultEur).toContain("€");

    // English (en-GB) uses comma thousands and dot decimals across every currency.
    expect(formatMoney(124050, "EUR", "en")).toBe("€1,240.50");
    expect(formatMoney(124050, "CHF", "en")).toMatch(/^CHF\s1,240\.50$/);
    expect(formatMoney(124050, "USD", "en")).toBe("$1,240.50");
    expect(formatMoney(124050, "GBP", "en")).toBe("£1,240.50");

    // Italian (it-IT) uses dot thousands (5+ digits) and comma decimals across every currency.
    expect(formatMoney(1282748, "EUR", "it")).toMatch(/^12\.827,48\s€$/);
    expect(formatMoney(1282748, "CHF", "it")).toMatch(/^12\.827,48\sCHF$/);
    expect(formatMoney(1282748, "USD", "it")).toMatch(/^12\.827,48\s\$$/);
    expect(formatMoney(1282748, "GBP", "it")).toMatch(/^12\.827,48\s£$/);

    expect(normalizeCurrency("  usd ")).toBe("USD");
    expect(normalizeCurrency("invalid")).toBe("EUR");
    expect(normalizeCurrency(null)).toBe("EUR");
    expect(isSupportedCurrency("eur")).toBe(true);
    expect(isSupportedCurrency("JPY")).toBe(false);
  });

  it("formats compact chart axis labels matching the currency symbol convention", () => {
    expect(formatMoneyCompact(146000)).toContain("€");
    expect(formatMoneyCompact(146000, "EUR", "en")).toBe("€1.5k");
    expect(formatMoneyCompact(146000, "CHF", "en")).toMatch(/^CHF\s1\.5k$/);
    expect(formatMoneyCompact(8500, "EUR", "en")).toBe("€85");
    expect(formatMoneyCompact(146000, "USD", "en")).toBe("$1.5k");
    expect(formatMoneyCompact(146000, "EUR", "it")).toMatch(/^1,5\s?K\s€$/i);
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

  it("formats FX rate labels with trimmed decimals and small-rate precision", () => {
    expect(formatFxRateLabel("1.0800")).toBe("1.08");
    expect(formatFxRateLabel("2.0000")).toBe("2");
    expect(formatFxRateLabel("0.93456")).toBe("0.9346");
    expect(formatFxRateLabel("0.0004567")).toBe("0.0004567");
    expect(formatFxRateLabel("invalid")).toBe("invalid");
  });
});
