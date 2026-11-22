/**
 * Where to go after signing in, from `?next=`. Only paths inside Big-Matrix Ops are
 * allowed, so a crafted link cannot send someone to another site.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const value = raw.trim();
  // Must be a path on this site: "/x", never "//host", "/\host" or "https://host".
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  // Never send people back into the sign-in flow.
  if (/^\/(sign-in|invite|forgot-password|reset-password)(\/|$|\?)/.test(value)) return fallback;
  return value;
}

/** Adds `?next=` to a sign-in route when there is somewhere to return to. */
export function withNext(path: string, next: string | null | undefined): string {
  const safe = safeNextPath(next, "");
  return safe && safe !== "/" ? `${path}?next=${encodeURIComponent(safe)}` : path;
}
