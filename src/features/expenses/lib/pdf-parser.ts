import type { ParsedExpenseRow } from "../schemas";
import {
  categorizeExpense,
  extractMerchantName,
  normalizeDateString,
  parseMoneyCents,
} from "./csv-parser";
import { extractTextFromPdfBytes } from "./pdf-text-extract";

const DATE_LINE_PATTERN =
  /^(\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4})\s+(.+?)\s+(?:(CHF|EUR|USD|GBP)\s+)?(-?\d[\d'\u2019.,]*\d|\d)(?:\s+(CHF|EUR|USD|GBP))?$/i;

/** Parses extracted PDF statement lines into normalized expense rows. */
export function parsePdfStatementText(text: string, defaultCurrency = "CHF"): ParsedExpenseRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const parsed: ParsedExpenseRow[] = [];

  for (const line of lines) {
    const match = DATE_LINE_PATTERN.exec(line);
    if (!match) {
      continue;
    }

    const occurredDate = normalizeDateString(match[1] ?? "");
    if (!occurredDate) {
      continue;
    }

    const rawDescription = (match[2] ?? "").trim();
    const currency = (match[3] ?? match[5] ?? defaultCurrency).toUpperCase();
    const signedCents = parseMoneyCents(match[4] ?? "");
    if (signedCents === null || signedCents === 0) {
      continue;
    }

    // Skip explicit positive credit inflows if labelled as credit/refund/salary.
    if (signedCents > 0 && /\b(credit|salary|lohn|refund|gutschrift)\b/i.test(rawDescription)) {
      continue;
    }

    const amountCents = Math.abs(signedCents);
    const merchant = extractMerchantName(rawDescription);

    parsed.push({
      occurredDate,
      monthKey: occurredDate.slice(0, 7),
      merchant,
      description: rawDescription,
      category: categorizeExpense(merchant, rawDescription),
      amountCents,
      currency,
      sourceLine: line.slice(0, 480),
    });
  }

  return parsed;
}

/** Extracts text from PDF bytes and parses expense rows deterministically. */
export function parsePdfExpenseStatement(
  pdfBytes: Uint8Array,
  defaultCurrency = "CHF",
): { rows: ParsedExpenseRow[]; extractedText: string } {
  const extractedText = extractTextFromPdfBytes(pdfBytes);
  const rows = parsePdfStatementText(extractedText, defaultCurrency);
  return { rows, extractedText };
}
