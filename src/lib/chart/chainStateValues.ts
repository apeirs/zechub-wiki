type ExpiryCounts = { zero?: number; pre_overwinter?: number };
type VersionCounts = { v1?: number; v2?: number };

/**
 * Splits the transactions without an expiry into "zero expiry" and
 * "pre-Overwinter".
 *
 * The scanner behind results.json counts an expiry height of 0 as
 * `pre_overwinter`, so its `zero` is always 0. Only v1 and v2 transactions have
 * no expiry field (ZIP 203); in every later version 0 means "never expires".
 */
export function splitExpiry(
  expiry: ExpiryCounts | undefined,
  types: VersionCounts | undefined,
): { zero: number; preOverwinter: number } {
  const unset = (expiry?.zero ?? 0) + (expiry?.pre_overwinter ?? 0);
  const preOverwinter = Math.min((types?.v1 ?? 0) + (types?.v2 ?? 0), unset);
  return { zero: unset - preOverwinter, preOverwinter };
}

/** A block height typed by a reader, or null if it is not a whole number. */
export function coinbaseLookupHeight(input: string): number | null {
  const text = input.trim();
  return /^\d{1,9}$/.test(text) ? Number(text) : null;
}
