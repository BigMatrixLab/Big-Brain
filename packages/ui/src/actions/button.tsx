import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { cx } from "../lib/cx";

export type ButtonVariant = "default" | "solid" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Default is tinted amber. Use Solid once per view, for the action the page exists for. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading Lucide icon. The label always stays. */
  icon?: LucideIcon;
  /** Shows a trailing chevron and sets aria-haspopup="menu". */
  menu?: boolean;
  /** Busy: spinner plus `busyLabel` ("Submitting..."), blocks clicks, keeps focus and width. */
  busy?: boolean;
  busyLabel?: ReactNode;
}

/** Button. Spec: design/components/standard/Button. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", icon: Icon, menu, busy, busyLabel, className, children, type = "button", onClick, style, ...rest },
  ref,
) {
  const innerRef = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => innerRef.current as HTMLButtonElement);
  // Width before going busy, so "Submitting..." never makes the button jump.
  const idleWidth = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!busy && innerRef.current) idleWidth.current = innerRef.current.offsetWidth;
  });

  return (
    <button
      ref={innerRef}
      type={type}
      className={cx(
        "bb-btn",
        variant !== "default" && `bb-btn--${variant}`,
        size !== "md" && `bb-btn--${size}`,
        className,
      )}
      aria-haspopup={menu ? "menu" : undefined}
      {...rest}
      aria-busy={busy || undefined}
      aria-disabled={busy || rest["aria-disabled"] || undefined}
      style={busy ? { cursor: "progress", minWidth: idleWidth.current, ...style } : style}
      onClick={busy ? (event) => event.preventDefault() : onClick}
    >
      {busy ? <span className="bb-spin" aria-hidden /> : Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      {busy && busyLabel ? busyLabel : children}
      {menu && !busy ? <ChevronDown className="bb-ico bb-ico--end" aria-hidden /> : null}
    </button>
  );
});
