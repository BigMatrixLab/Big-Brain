"use client";

import NextLink from "next/link";
import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx, LoadingRegion, Skeleton } from "@big-brain/ui";

/**
 * The Big Brain logo at sign-in size (.bb-logo in the theme CSS). Standard sets it
 * in an ink tile (`bb-signin__mark`); in FUI the tile is `display: contents`, so the
 * bare accent logo stays exactly as it was.
 */
export function BrandMark() {
  return (
    <span aria-hidden className="bb-signin__mark fui:contents">
      <span className="bb-logo h-14 w-[52px] standard:size-[26px]" />
    </span>
  );
}

export type TileTone = "accent" | "success" | "attention" | "danger";

/**
 * Large icon tile at the top of a card. FUI has no icon-tile rule yet, so the
 * fui: classes draw an outlined square in the same tone.
 */
export function StatusTile({ icon: Icon, tone = "accent" }: { icon: LucideIcon; tone?: TileTone }) {
  return (
    <span
      aria-hidden
      className="bb-icon-tile bb-icon-tile--lg fui:inline-grid fui:size-12 fui:place-content-center fui:border fui:border-(--tone) fui:text-(--tone)"
      style={{ "--tone": `var(--${tone})` } as CSSProperties}
      data-tone={tone}
    >
      <Icon className="bb-ico" aria-hidden />
    </span>
  );
}

export interface AuthCardProps {
  /** Icon tile or the brand mark (default). */
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  /** Footer line: invite-only note or a way back. */
  foot?: ReactNode;
  /** Wider card for the invite steps and the install guide. */
  wide?: boolean;
  /** Centre the body content (code boxes). */
  centred?: boolean;
  className?: string;
}

/** The `bb-signin` card from design/components/standard/SignIn. */
export function AuthCard({ icon, title, subtitle, children, foot, wide, centred, className }: AuthCardProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cx("bb-signin bb-cut w-full", wide ? "max-w-[560px]" : "max-w-[400px]", className)}
    >
      <div className="bb-signin__brand">
        {icon ?? <BrandMark />}
        <h1 id={titleId} className="type-section m-0 text-text">
          {title}
        </h1>
        {subtitle ? <p className="type-meta m-0 text-text-muted">{subtitle}</p> : null}
      </div>
      {children ? <div className={cx("bb-signin__body", centred && "items-stretch")}>{children}</div> : null}
      {foot ? <div className="bb-signin__foot flex-wrap text-center">{foot}</div> : null}
    </section>
  );
}

/** Loading card: skeleton title and fields in the card's shape. */
export function AuthCardSkeleton({ label, wide }: { label: string; wide?: boolean }) {
  return (
    <section className={cx("bb-signin bb-cut w-full", wide ? "max-w-[560px]" : "max-w-[400px]")}>
      <LoadingRegion label={label} className="flex flex-col items-center gap-3 px-6 pt-7 pb-6">
        <Skeleton shape="tile" width={48} />
        <Skeleton width="60%" height={20} />
        <Skeleton width="80%" />
        <span className="mt-3 flex w-full flex-col gap-3">
          <Skeleton width="30%" />
          <Skeleton height={36} />
          <Skeleton width="30%" />
          <Skeleton height={36} />
          <Skeleton height={46} className="mt-2" />
        </span>
      </LoadingRegion>
    </section>
  );
}

type LinkButtonVariant = "solid" | "secondary" | "ghost" | "default";

/** A link that looks like a button, for "Go to Home" and "Request a new link". Links go somewhere. */
export function LinkButton({
  href,
  variant = "secondary",
  size,
  icon: Icon,
  children,
  className,
  onClick,
}: {
  href: string;
  variant?: LinkButtonVariant;
  size?: "sm" | "lg";
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <NextLink
      href={href}
      onClick={onClick}
      className={cx("bb-btn no-underline", variant !== "default" && `bb-btn--${variant}`, size && `bb-btn--${size}`, className)}
    >
      {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      {children}
    </NextLink>
  );
}

/** An action that reads as a link ("Use a recovery code"). It does something, so it is a button. */
export function TextButton({ className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cx("bb-link cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)", className)}
      {...rest}
    />
  );
}

/** Inline link styled like the theme's links, with client-side navigation. */
export function TextLink({ href, children, className, onClick }: { href: string; children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <NextLink href={href} className={cx("bb-link", className)} onClick={onClick}>
      {children}
    </NextLink>
  );
}
