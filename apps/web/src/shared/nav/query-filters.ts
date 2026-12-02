/**
 * Reads one value of a closed set from a query parameter, so a hand-typed or stale
 * link (`?status=nonsense`) falls back to the default instead of breaking the list.
 */
export function parseEnumParam<T extends string>(raw: string | null, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(raw ?? "") ? (raw as T) : fallback;
}
