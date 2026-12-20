import { DEFAULT_CURRENCY } from "@/lib/currency";

import type { ParsedExpenseRow } from "../schemas";
import {
  categorizeExpense,
  extractMerchantName,
  normalizeDateString,
  parseMoneyCents,
} from "./csv-parser";
import { extractTextFromPdfBytes } from "./pdf-text-extract";

const LEADING_DATE_PATTERN = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4})\s+/;
const CURRENCY_TOKEN_PATTERN = /^(?:CHF|EUR|USD|GBP)$/i;
const AMOUNT_TOKEN_PATTERN = /^-?(?:\d[\d'\u2019.,]*\d|\d)$/;

function parseStatementLine(line: string, defaultCurrency: string) {
  const dateMatch = LEADING_DATE_PATTERN.exec(line);
  if (!dateMatch) {
    return null;
  }

  const occurredDate = normalizeDateString(dateMatch[1] ?? "");
  if (!occurredDate) {
    return null;
  }

  const tokens = line.slice(dateMatch[0].length).split(" ").filter(Boolean);
  if (tokens.length < 2) {
    return null;
  }

  let trailingCurrency: string | undefined;
  if (CURRENCY_TOKEN_PATTERN.test(tokens[tokens.length - 1] ?? "")) {
    trailingCurrency = tokens.pop();
  }

  const amountToken = tokens.pop() ?? "";
  if (!AMOUNT_TOKEN_PATTERN.test(amountToken)) {
    return null;
  }

  let leadingCurrency: string | undefined;
  if (CURRENCY_TOKEN_PATTERN.test(tokens[tokens.length - 1] ?? "")) {
    leadingCurrency = tokens.pop();
  }

  const rawDescription = tokens.join(" ").trim();
  if (!rawDescription) {
    return null;
  }

  return {
    occurredDate,
    rawDescription,
    currency: (leadingCurrency ?? trailingCurrency ?? defaultCurrency).toUpperCase(),
    amountToken,
  };
}

/** Parses extracted PDF statement lines into normalized expense rows. */
export function parsePdfStatementText(
  text: string,
  defaultCurrency = DEFAULT_CURRENCY,
): ParsedExpenseRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const parsed: ParsedExpenseRow[] = [];

  for (const line of lines) {
    const entry = parseStatementLine(line, defaultCurrency);
    if (!entry) {
      continue;
    }

    const { occurredDate, rawDescription, currency, amountToken } = entry;
    const signedCents = parseMoneyCents(amountToken);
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
  defaultCurrency = DEFAULT_CURRENCY,
): { rows: ParsedExpenseRow[]; extractedText: string } {
  const extractedText = extractTextFromPdfBytes(pdfBytes);
  const rows = parsePdfStatementText(extractedText, defaultCurrency);
  return { rows, extractedText };
}
