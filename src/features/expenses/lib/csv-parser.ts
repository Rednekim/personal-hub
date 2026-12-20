import { DEFAULT_CURRENCY } from "@/lib/currency";

import type { ExpenseCategory, ParsedExpenseRow } from "../schemas";

const CATEGORY_RULES: ReadonlyArray<{ category: ExpenseCategory; pattern: RegExp }> = [
  {
    category: "Housing",
    pattern: /rent|miete|loyer|immobilien|verwaltung|wincasa|livit|mortgage|hypothek/i,
  },
  {
    category: "Groceries",
    pattern: /coop|migros|aldi|lidl|denner|manor food|spar|supermarket|grocery|bio|backerei/i,
  },
  {
    category: "Transport",
    pattern: /sbb|cff|ffs|zvv|vbz|tpg|uber|bolt|shell|bp\b|parking|bahn|tram|train|fuel/i,
  },
  {
    category: "Utilities",
    pattern:
      /ewz|ekz|swisscom|sunrise|salt|electricity|strom|water|wasser|internet|mobile|billag|serafe/i,
  },
  {
    category: "Subscriptions",
    pattern:
      /netflix|spotify|apple|icloud|google|youtube|openai|anthropic|chatgpt|notion|adobe|github/i,
  },
  {
    category: "Health",
    pattern:
      /apotheke|pharmacy|pharmacie|sanitas|css|swica|helsana|assura|doctor|dentist|arzt|clinic/i,
  },
  {
    category: "Dining",
    pattern:
      /cafe|kaffee|coffee|starbucks|restaurant|bistro|pizza|sushi|bakery|bar\b|lunch|dinner/i,
  },
  {
    category: "Travel",
    pattern: /swiss air|easyjet|lufthansa|airbnb|booking\.com|hotel|hostel|flight|airport/i,
  },
  {
    category: "Shopping",
    pattern: /galaxus|digitec|ikea|amazon|zalando|zara|h&m|decathlon|apple store|media markt/i,
  },
];

/** Infers an expense category from merchant and description text. */
export function categorizeExpense(merchant: string, description: string): ExpenseCategory {
  const haystack = `${merchant} ${description}`;
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.category;
    }
  }
  return "Other";
}

/** Extracts a concise merchant name from raw bank statement descriptions. */
export function extractMerchantName(rawDescription: string): string {
  const cleaned = rawDescription
    .replace(/\b(card|visa|mastercard|debit|twint|purchase|e-banking|pos)\b/gi, " ")
    .replace(/\b\d{2}\.\d{2}\.\d{2,4}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return rawDescription.trim().slice(0, 80) || "Unknown merchant";
  }

  const parts = cleaned
    .split(/[;/|,-]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const candidate = parts[0] ?? cleaned;
  return candidate.slice(0, 80).trim();
}

/** Normalizes ISO, Swiss/EU dot, or slash dates to YYYY-MM-DD. */
export function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim();

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return validateCalendarParts(year, month, day);
  }

  const euMatch = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(trimmed);
  if (euMatch) {
    const first = Number(euMatch[1]);
    const second = Number(euMatch[2]);
    const year = Number(euMatch[3]);
    // Treat DD.MM.YYYY and DD/MM/YYYY as day-first unless second > 12.
    if (second > 12 && first <= 12) {
      return validateCalendarParts(year, first, second);
    }
    return validateCalendarParts(year, second, first);
  }

  return null;
}

function validateCalendarParts(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Parses Swiss/EU formatted monetary strings into signed integer minor units (cents). */
export function parseMoneyCents(raw: string): number | null {
  const cleaned = raw
    .replace(/\u00a0/g, " ")
    .replace(/(CHF|EUR|USD|GBP)/gi, "")
    .replace(/['\u2019\s]/g, "")
    .trim();

  if (!cleaned || !/^-?[\d.,]+$/.test(cleaned)) {
    return null;
  }

  let normalized = cleaned;
  const lastComma = normalized.lastIndexOf(",");
  const lastDot = normalized.lastIndexOf(".");

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (lastComma > -1) {
    const decimals = normalized.length - lastComma - 1;
    normalized = decimals <= 2 ? normalized.replace(",", ".") : normalized.replace(/,/g, "");
  }

  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 100);
}

function splitDelimitedLine(line: string, delimiter: "," | ";" | "\t"): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? "";
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: string[]): "," | ";" | "\t" {
  for (const line of lines.slice(0, 10)) {
    const semicolons = (line.match(/;/g) ?? []).length;
    const commas = (line.match(/,/g) ?? []).length;
    const tabs = (line.match(/\t/g) ?? []).length;
    if (semicolons > commas && semicolons >= 2) {
      return ";";
    }
    if (tabs > commas && tabs >= 2) {
      return "\t";
    }
    if (commas >= 2) {
      return ",";
    }
  }
  return ",";
}

interface ColumnMap {
  dateIdx: number;
  descIdx: number;
  merchantIdx: number;
  categoryIdx: number;
  amountIdx: number;
  debitIdx: number;
  creditIdx: number;
  currencyIdx: number;
}

function findHeaderAndColumns(
  lines: string[],
  delimiter: "," | ";" | "\t",
): { headerIndex: number; columns: ColumnMap } | null {
  for (let idx = 0; idx < Math.min(lines.length, 15); idx++) {
    const line = lines[idx];
    if (!line) {
      continue;
    }
    const headers = splitDelimitedLine(line, delimiter).map((h) => h.toLowerCase());
    const dateIdx = headers.findIndex((h) =>
      /\b(date|data|datum|booking|valuta|trade date|buchungstag|data valuta)\b/.test(h),
    );
    const amountIdx = headers.findIndex((h) => /\b(amount|importo|betrag|montant|value)\b/.test(h));
    const debitIdx = headers.findIndex((h) =>
      /\b(debit|addebito|belastung|ausgabe|uscita|withdrawal)\b/.test(h),
    );
    const creditIdx = headers.findIndex((h) =>
      /\b(credit|accredito|gutschrift|einnahme|entrata|deposit)\b/.test(h),
    );

    if (dateIdx >= 0 && (amountIdx >= 0 || debitIdx >= 0)) {
      const descIdx = headers.findIndex((h) =>
        /\b(description|descrizione|text|buchungstext|details|dettagli|memo|title|label|narrative)\b/.test(
          h,
        ),
      );
      const merchantIdx = headers.findIndex((h) =>
        /\b(merchant|esercente|payee|recipient|beneficiario|empfaenger|counterparty|name)\b/.test(
          h,
        ),
      );
      const categoryIdx = headers.findIndex((h) =>
        /\b(category|categoria|kategorie|group)\b/.test(h),
      );
      const currencyIdx = headers.findIndex((h) =>
        /\b(currency|valuta|waehrung|ccy|cur)\b/.test(h),
      );

      return {
        headerIndex: idx,
        columns: {
          dateIdx,
          descIdx: descIdx >= 0 ? descIdx : merchantIdx >= 0 ? merchantIdx : 1,
          merchantIdx,
          categoryIdx,
          amountIdx,
          debitIdx,
          creditIdx,
          currencyIdx,
        },
      };
    }
  }
  return null;
}

const VALID_CATEGORIES = new Set<string>([
  "Groceries",
  "Housing",
  "Transport",
  "Dining",
  "Utilities",
  "Health",
  "Subscriptions",
  "Shopping",
  "Travel",
  "Other",
]);

function normalizeCategory(
  raw: string | undefined,
  merchant: string,
  description: string,
): ExpenseCategory {
  if (raw) {
    const trimmed = raw.trim();
    const match = Array.from(VALID_CATEGORIES).find(
      (cat) => cat.toLowerCase() === trimmed.toLowerCase(),
    );
    if (match) {
      return match as ExpenseCategory;
    }
  }
  return categorizeExpense(merchant, description);
}

/** Parses CSV or semicolon-separated bank/expense statements into normalized expense rows. */
export function parseCsvExpenses(
  csvText: string,
  defaultCurrency = DEFAULT_CURRENCY,
): ParsedExpenseRow[] {
  const cleanText = csvText.replace(/^\uFEFF/, "");
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return [];
  }

  const delimiter = detectDelimiter(lines);
  const headerInfo = findHeaderAndColumns(lines, delimiter);
  if (!headerInfo) {
    return [];
  }

  const { headerIndex, columns } = headerInfo;
  const rawRecords: Array<{
    occurredDate: string;
    description: string;
    merchant: string;
    categoryRaw?: string;
    signedAmountCents: number;
    isDebitColumn: boolean;
    currency: string;
    sourceLine: string;
  }> = [];

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      continue;
    }
    const cells = splitDelimitedLine(line, delimiter);
    const occurredDate = normalizeDateString(cells[columns.dateIdx] ?? "");
    if (!occurredDate) {
      continue;
    }

    const description = (cells[columns.descIdx] ?? "").trim() || "Bank transaction";
    const merchantCell = columns.merchantIdx >= 0 ? (cells[columns.merchantIdx] ?? "").trim() : "";
    const merchant = merchantCell || extractMerchantName(description);
    const currencyRaw =
      columns.currencyIdx >= 0 ? (cells[columns.currencyIdx] ?? "").trim().toUpperCase() : "";
    const currency = /^[A-Z]{3}$/.test(currencyRaw) ? currencyRaw : defaultCurrency;

    let signedAmountCents: number | null = null;
    let isDebitColumn = false;

    if (columns.debitIdx >= 0) {
      const debitVal = parseMoneyCents(cells[columns.debitIdx] ?? "");
      const creditVal =
        columns.creditIdx >= 0 ? parseMoneyCents(cells[columns.creditIdx] ?? "") : null;
      if (debitVal !== null && Math.abs(debitVal) > 0) {
        signedAmountCents = -Math.abs(debitVal);
        isDebitColumn = true;
      } else if (creditVal !== null && Math.abs(creditVal) > 0) {
        // Income/credit row in a debit/credit bank statement: skip.
        continue;
      }
    } else if (columns.amountIdx >= 0) {
      signedAmountCents = parseMoneyCents(cells[columns.amountIdx] ?? "");
    }

    if (signedAmountCents === null || signedAmountCents === 0) {
      continue;
    }

    rawRecords.push({
      occurredDate,
      description,
      merchant,
      categoryRaw: columns.categoryIdx >= 0 ? cells[columns.categoryIdx] : undefined,
      signedAmountCents,
      isDebitColumn,
      currency,
      sourceLine: line.slice(0, 480),
    });
  }

  const hasNegativeAmounts = rawRecords.some((r) => r.signedAmountCents < 0);

  const parsed: ParsedExpenseRow[] = [];
  for (const record of rawRecords) {
    // If the statement mixes positive credits and negative debits, keep only debits (expenses).
    if (hasNegativeAmounts && !record.isDebitColumn && record.signedAmountCents > 0) {
      continue;
    }
    const amountCents = Math.abs(record.signedAmountCents);
    if (amountCents === 0) {
      continue;
    }

    parsed.push({
      occurredDate: record.occurredDate,
      monthKey: record.occurredDate.slice(0, 7),
      merchant: record.merchant,
      description: record.description,
      category: normalizeCategory(record.categoryRaw, record.merchant, record.description),
      amountCents,
      currency: record.currency,
      sourceLine: record.sourceLine,
    });
  }

  return parsed;
}
