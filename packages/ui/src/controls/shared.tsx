import { useCallback, type CSSProperties, type ReactNode, type Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { cx } from "../lib/cx";

/** Colour of an icon tile. Each maps to a theme token, never a raw colour. */
export type IconTone =
  | "accent"
  | "success"
  | "attention"
  | "danger"
  | "role-superadmin"
  | "role-researcher"
  | "role-research-assistant"
  | "role-software-developer";

/** Sets `--tone` for `.bb-icon-tile`, the same way the previews do. */
export function toneStyle(tone: IconTone): CSSProperties {
  return { "--tone": `var(--${tone})` } as CSSProperties;
}

export function IconTile({ icon: Icon, tone = "accent", size }: { icon: LucideIcon; tone?: IconTone; size?: "sm" | "lg" }) {
  return (
    <span className={cx("bb-icon-tile inline-grid flex-none place-content-center", size && `bb-icon-tile--${size}`)} style={toneStyle(tone)} aria-hidden>
      <Icon className="bb-ico" aria-hidden />
    </span>
  );
}

interface MessageProps {
  id?: string;
  children: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

/**
 * Layout glue (flex, gap, alignment) below repeats the Standard CSS values, so
 * Standard is unchanged and FUI, which lacks bb-choice, bb-setting,
 * bb-icon-tile, bb-receipt, bb-otherway and flex field messages, still lays
 * out. Looks stay in the theme CSS. Standard v4 centres the card's items
 * (v4/forms.css), so the top alignment applies to FUI only.
 */
export const choiceLayout = "flex fui:items-start gap-3";

/** Hint, error and success lines under a control (markup from the TextField preview). */
export function FieldHint({ id, children, className, role }: MessageProps) {
  return (
    <span id={id} role={role} className={cx("bb-field__hint flex items-start gap-1.5", className)}>
      <Info className="bb-ico" aria-hidden />
      <span>{children}</span>
    </span>
  );
}

export function FieldError({ id, children, className, role }: MessageProps) {
  return (
    <span id={id} role={role} className={cx("bb-field__error flex items-start gap-1.5", className)}>
      <CircleAlert className="bb-ico" aria-hidden />
      <span>{children}</span>
    </span>
  );
}

export function FieldOk({ id, children, className, role }: MessageProps) {
  return (
    <span id={id} role={role} className={cx("bb-field__ok flex items-center gap-1.5", className)}>
      <CircleCheck className="bb-ico" aria-hidden />
      <span>{children}</span>
    </span>
  );
}

/** Joins ids for aria-describedby, skipping empty ones. */
export function describedBy(...ids: Array<string | false | null | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

/** One callback ref that feeds a forwarded ref and a local one. */
export function useMergedRef<T>(...refs: Array<Ref<T> | undefined>): (node: T | null) => void {
  // The refs array is the dependency list on purpose: a new ref means a new callback.
  return useCallback((node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  }, refs);
}

/**
 * Disabled look for native controls. The theme CSS has no disabled rule for
 * checks, switches, ranges, code boxes or the drop zone yet, so this uses the
 * --opacity-disabled token (reported as a design-system gap).
 */
export const disabledLook = "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-(--opacity-disabled)";
