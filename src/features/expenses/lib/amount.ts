import { MAX_SAFE_INT32_CENTS } from "@/server/fx/frankfurter";

const WHOLE = /^\d+$/;
const ONE_SEPARATOR = /^\d+[.,]\d{1,2}$/;
const DOT_GROUPS_COMMA_DECIMAL = /^\d{1,3}(\.\d{3})+,\d{1,2}$/;
const COMMA_GROUPS_DOT_DECIMAL = /^\d{1,3}(,\d{3})+\.\d{1,2}$/;

/**
 * Parses a typed amount in Italian or English notation into cents.
 * Returns null for anything unclear, such as "1.234", which could mean two amounts.
 */
export function parseAmountCents(raw: string): number | null {
  const cleaned = raw.replace(/['\u2019\s]/g, "");
  let normalized: string;
  if (WHOLE.test(cleaned) || ONE_SEPARATOR.test(cleaned)) {
    normalized = cleaned.replace(",", ".");
  } else if (DOT_GROUPS_COMMA_DECIMAL.test(cleaned)) {
    normalized = cleaned.replaceAll(".", "").replace(",", ".");
  } else if (COMMA_GROUPS_DOT_DECIMAL.test(cleaned)) {
    normalized = cleaned.replaceAll(",", "");
  } else {
    return null;
  }
  const cents = Math.round(Number(normalized) * 100);
  return cents > 0 && cents <= MAX_SAFE_INT32_CENTS ? cents : null;
}
