"use client";

import { forwardRef, useId, type HTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { cx } from "../lib/cx";
import { TONE_ICON, toneStyle, type Tone } from "./tone";

function DismissButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm shrink-0"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <X className="bb-ico" aria-hidden />
    </button>
  );
}

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** info (amber tip), success (green), attention (indigo), danger (red). */
  tone?: Tone;
  /** What happened. */
  title: ReactNode;
  /** Why, and what to do next. */
  children?: ReactNode;
  /** The way forward: a small button or link. */
  actions?: ReactNode;
  /** Replaces the tone's default icon. */
  icon?: LucideIcon;
  titleAs?: "h2" | "h3" | "h4" | "div";
  /**
   * Urgent, new problems: the title and text are announced at once with `role="alert"`.
   * The actions and the dismiss button stay outside the live region. Otherwise a labelled region.
   */
  urgent?: boolean;
  /** Shows a dismiss button. Only when ignoring the alert is safe. */
  onDismiss?: () => void;
  dismissLabel?: string;
}

/** Inline alert about the state of a page or form. Spec: design/components/standard/Alert. */
export const Alert = forwardRef<HTMLDivElement, AlertProps>(function Alert(
  {
    tone = "info",
    title,
    children,
    actions,
    icon,
    titleAs: TitleTag = "h3",
    urgent,
    onDismiss,
    dismissLabel = "Dismiss",
    className,
    style,
    ...rest
  },
  ref,
) {
  const titleId = `${useId()}-title`;
  const Icon = icon ?? TONE_ICON[tone];
  return (
    <div
      ref={ref}
      role={urgent ? undefined : "region"}
      aria-labelledby={urgent ? undefined : titleId}
      className={cx("bb-alert min-w-0", tone === "danger" && "bb-alert--danger", className)}
      style={{ ...toneStyle(tone), ...style }}
      data-tone={tone}
      {...rest}
    >
      <Icon className="bb-ico" aria-hidden />
      <div className="bb-alert__body min-w-0">
        <div role={urgent ? "alert" : undefined}>
          <TitleTag id={titleId} className="bb-alert__title">
            {title}
          </TitleTag>
          {children ? <div className="bb-alert__text">{children}</div> : null}
        </div>
        {actions ? <div className="bb-alert__actions mt-2 flex flex-wrap gap-2 standard:mt-0">{actions}</div> : null}
      </div>
      {onDismiss ? <DismissButton onClick={onDismiss} label={dismissLabel} /> : null}
    </div>
  );
});

export interface BannerProps extends HTMLAttributes<HTMLDivElement> {
  /** Defaults to info (amber). */
  tone?: Tone;
  /** One sentence. Lead with the news in bold. */
  children: ReactNode;
  /** One button, verb plus noun. */
  action?: ReactNode;
  icon?: LucideIcon;
  urgent?: boolean;
  onDismiss?: () => void;
  dismissLabel?: string;
}

/** Page-wide banner under the toolbar. Spec: design/components/standard/Alert (Banner). */
export const Banner = forwardRef<HTMLDivElement, BannerProps>(function Banner(
  { tone = "info", children, action, icon, urgent, onDismiss, dismissLabel = "Dismiss", className, style, ...rest },
  ref,
) {
  const Icon = icon ?? TONE_ICON[tone];
  return (
    <div
      ref={ref}
      className={cx("bb-banner flex min-w-0 flex-wrap items-center gap-3", className)}
      style={tone === "info" ? style : { ...toneStyle(tone), ...style }}
      data-tone={tone}
      {...rest}
    >
      <Icon className="bb-ico" aria-hidden />
      {/* Only the sentence is announced; the action and dismiss button stay outside the alert. */}
      <span role={urgent ? "alert" : undefined} className="bb-banner__text min-w-0 basis-48">
        {children}
      </span>
      {action}
      {onDismiss ? <DismissButton onClick={onDismiss} label={dismissLabel} /> : null}
    </div>
  );
});
