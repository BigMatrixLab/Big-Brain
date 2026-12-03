import { useState, type CSSProperties } from "react";
import { cx } from "../lib/cx";

export type AvatarSize = "sm" | "md" | "lg";
export type AvatarPresence = "online" | "away" | "offline";

const PRESENCE_CLASS: Record<AvatarPresence, string> = { online: "", away: "is-away", offline: "is-off" };
const PRESENCE_WORD: Record<AvatarPresence, string> = { online: "online", away: "away", offline: "offline" };

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);

/** "Dr Monir Uddin" -> "MU", "Nadia Karim" -> "NK", "Imran" -> "IM". Skips titles such as Dr and Md. */
export function initialsFrom(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  const meaningful = words.filter((w) => !HONORIFICS.has(w.toLowerCase()));
  const parts = meaningful.length > 0 ? meaningful : words;
  if (parts.length === 0) return "?";
  const first = parts[0] ?? "";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/** Inline style that passes a role colour from the API to the theme CSS (`--role`). */
export function roleStyle(color: string | undefined, style?: CSSProperties): CSSProperties | undefined {
  if (!color) return style;
  return { ...style, ["--role" as string]: color } as CSSProperties;
}

export interface AvatarProps {
  /** Full name. Used for the initials and, when not decorative, the accessible name. */
  name: string;
  /** Role colour from the API (hex). Tints the circle and the initials. */
  color?: string;
  /** Photo URL. Falls back to initials if it fails to load. */
  src?: string;
  size?: AvatarSize;
  /** Presence dot. Always pair it with words elsewhere ("Away since 10:12"). */
  presence?: AvatarPresence;
  /**
   * Decorative when the name is shown beside it (the default), so screen readers skip it.
   * Set false when the avatar stands alone: it then gets role="img" and the name.
   */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** Avatar. Spec: design/components/standard/Avatar. */
export function Avatar({ name, color, src, size = "md", presence, decorative = true, className, style }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(src) && failed !== src;
  const label = presence ? `${name}, ${PRESENCE_WORD[presence]}` : name;
  return (
    <span
      className={cx("bb-avatar bb-cut", size !== "md" && `bb-avatar--${size}`, className)}
      style={roleStyle(color, style)}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      {showImage ? (
        <img
          src={src}
          alt=""
          className="absolute inset-0 h-full w-full rounded-pill object-cover"
          onError={() => setFailed(src ?? null)}
          // The error can fire before hydration in the static export; catch it on mount too.
          ref={(img) => {
            if (img && img.complete && img.naturalWidth === 0) setFailed(src ?? null);
          }}
        />
      ) : (
        initialsFrom(name)
      )}
      {presence && <span className={cx("bb-avatar__presence", PRESENCE_CLASS[presence])} aria-hidden />}
    </span>
  );
}

export interface AvatarStackPerson {
  id?: string;
  name: string;
  color?: string;
  src?: string;
}

export interface AvatarStackProps {
  people: AvatarStackPerson[];
  /** How many avatars to show before the "+N" counter. The guideline caps it at four. */
  max?: number;
  size?: AvatarSize;
  /** Opens the full list. When given, the counter becomes a button. */
  onShowAll?: () => void;
  /** Noun for the screen-reader summary and the counter button: "7 members". */
  noun?: string;
  className?: string;
}

/** Overlapping avatars ending in a "+3" counter. Spec: design/components/standard/Avatar. */
export function AvatarStack({ people, max = 4, size = "md", onShowAll, noun = "members", className }: AvatarStackProps) {
  const shown = people.slice(0, max);
  const hidden = people.length - shown.length;
  const counterClass = cx("bb-avatar bb-avatar--more bb-cut", size !== "md" && `bb-avatar--${size}`);
  const mutedRole = { "--role": "var(--text-muted)" } as CSSProperties;
  const summary =
    hidden > 0
      ? `${shown.map((p) => p.name).join(", ")} and ${hidden} more`
      : shown.map((p) => p.name).join(", ");
  return (
    <span className={cx("bb-avatars", className)}>
      {shown.map((p, i) => (
        <Avatar key={p.id ?? `${p.name}-${i}`} name={p.name} color={p.color} src={p.src} size={size} />
      ))}
      {hidden > 0 &&
        (onShowAll ? (
          <button
            type="button"
            className={cx(counterClass, "cursor-pointer focus-visible:shadow-focus")}
            style={mutedRole}
            onClick={onShowAll}
            aria-label={`Show all ${people.length} ${noun}`}
          >
            +{hidden}
          </button>
        ) : (
          <span className={counterClass} style={mutedRole} aria-hidden>
            +{hidden}
          </span>
        ))}
      {/* Last, so the first avatar stays :first-child for the overlap rule. */}
      <span className="bb-sr">{summary}</span>
    </span>
  );
}
