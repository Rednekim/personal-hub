import type { ParsedExpenseRow } from "../schemas";

/** Normalizes merchant/description strings so minor spacing differences hash identically. */
export function normalizeDedupeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s.-]/gu, "");
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  return Array.from(view, (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface PreparedExpenseInsert extends ParsedExpenseRow {
  dedupeHash: string;
}

/**
 * Computes deterministic SHA-256 dedupe hashes per statement batch.
 * Genuine repeat same-day purchases in one file get distinct occurrence indices (0, 1),
 * while overlapping statement uploads produce the exact same hashes and skip cleanly.
 */
export async function assignOccurrenceHashes(
  userId: string,
  rows: ParsedExpenseRow[],
): Promise<PreparedExpenseInsert[]> {
  const occurrenceCounters = new Map<string, number>();
  const prepared: PreparedExpenseInsert[] = [];

  for (const row of rows) {
    const normalizedMerchant = normalizeDedupeText(row.merchant);
    const normalizedDesc = normalizeDedupeText(row.description);
    const baseKey = [
      userId,
      row.occurredDate,
      String(row.amountCents),
      row.currency.toUpperCase(),
      normalizedMerchant,
      normalizedDesc,
    ].join("|");

    const occurrenceIndex = occurrenceCounters.get(baseKey) ?? 0;
    occurrenceCounters.set(baseKey, occurrenceIndex + 1);

    const dedupeHash = await sha256Hex(`${baseKey}|${occurrenceIndex}`);
    prepared.push({
      ...row,
      dedupeHash,
    });
  }

  return prepared;
}
