import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { Tooltip } from "./tooltip";

export type IconButtonVariant = "ghost" | "secondary" | "default" | "solid" | "danger";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "aria-pressed" | "title"> {
  /** The action, not the picture: "Edit card", not "Pencil". Becomes aria-label and the tooltip. */
  label: string;
  icon: LucideIcon;
  /** Ghost by default; Secondary in toolbars on raised surfaces. */
  variant?: IconButtonVariant;
  /** 36px by default, 30px for "sm". 44px on touch screens either way. */
  size?: "sm" | "md";
  /** Makes it a toggle (mute, pin): sets aria-pressed and the amber tint when on. */
  pressed?: boolean;
  /** Shortcut shown in the tooltip and set as aria-keyshortcuts, for example "E". */
  shortcut?: string;
  /** Tooltip text when it should say more than the label. Default is the label. */
  tooltip?: ReactNode;
  /** Keep the tooltip open (specimens). */
  tooltipOpen?: boolean;
}

/**
 * A button holding one well-known icon, with its name in a tooltip.
 * Spec: design/components/standard/IconButton.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    icon: Icon,
    variant = "ghost",
    size = "md",
    pressed,
    shortcut,
    tooltip,
    tooltipOpen,
    className,
    type = "button",
    ...rest
  },
  ref,
) {
  return (
    <Tooltip
      content={tooltip ?? label}
      shortcut={shortcut}
      // The label already names the button; only link the tooltip when it adds words.
      describe={tooltip !== undefined}
      open={tooltipOpen}
    >
      <button
        ref={ref}
        type={type}
        className={cx(
          "bb-btn bb-btn--icon",
          variant !== "default" && `bb-btn--${variant}`,
          size === "sm" && "bb-btn--sm",
          // FUI has no theme class for the toggled-on state, so it uses these tokens.
          // Standard draws [aria-pressed="true"] as ink (v4/forms.css).
          pressed && "fui:bg-accent-soft fui:text-accent-text fui:hover:bg-accent-soft fui:hover:text-accent-text",
          className,
        )}
        aria-label={label}
        aria-pressed={pressed}
        aria-keyshortcuts={shortcut}
        {...rest}
      >
        <Icon className="bb-ico" aria-hidden />
      </button>
    </Tooltip>
  );
});
