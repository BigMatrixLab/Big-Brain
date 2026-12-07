"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  Building2,
  ChevronRight,
  CircleAlert,
  FlaskConical,
  Lock,
  LockOpen,
  MapPin,
  ReceiptText,
  RotateCcw,
  Users,
  Wallet,
} from "lucide-react";
import { cx } from "../../lib/cx";
import { Button } from "../../actions/button";
import { EmptyState } from "../../display/empty-state";
import { LoadingRegion, Skeleton, SkeletonItem } from "../../display/loader";
import { RollingNumber } from "../../display/rolling-number";
import { StatusTag } from "../../display/status-tag";
import { splitWidths } from "../../charts/mark-tip";
import { SegmentBar } from "../../data/segment-bar";
import { formatMonth, formatTakaExact } from "./records-format";

export type RecordsEntity = "solutions" | "lab";

export interface BudgetHead {
  id: string;
  name: string;
  allocatedPoisha: number;
  spentPoisha: number;
  /** Link to the head's transactions. */
  href?: string;
  /** Overrides the icon picked from the name. */
  icon?: LucideIcon;
}

export interface FundSummaryProps {
  name: string;
  entity?: RecordsEntity;
  /** "Grant", "Investment", "Client payment". */
  kind?: string;
  totalPoisha: number;
  spentPoisha: number;
  heads: BudgetHead[];
  /** Last closed month as "2026-10". Numbers up to its end can no longer change without a Superadmin reopening it. */
  closedThrough?: string;
  /** For Superadmins: where months are reopened. Replaces "Superadmin to reopen" with a "Reopen a month" link. */
  reopenHref?: string;
  /** "View all" in the head: the fund sheet. */
  onViewAll?: () => void;
  /** Opens a head's transactions when it has no `href`. */
  onOpenHead?: (head: BudgetHead) => void;
  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  /** Shown in the empty state when there are no heads, for example an "Add budget head" button for Superadmins. */
  emptyAction?: ReactNode;
  className?: string;
}

const ENTITY: Record<RecordsEntity, { name: string; icon: LucideIcon }> = {
  solutions: { name: "Company", icon: Building2 },
  lab: { name: "Lab", icon: FlaskConical },
};

/** An icon for a budget head from its name; receipt for anything not recognised. */
export function budgetHeadIcon(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (/salar|staff|honorari|people/.test(n)) return Users;
  if (/travel|field|transport/.test(n)) return MapPin;
  if (/equipment|lab|consumable|material/.test(n)) return FlaskConical;
  return ReceiptText;
}

/** Whole-number share of the fund total, never NaN. */
function fundPct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function tone(value: string): CSSProperties {
  return { "--tone": value } as CSSProperties;
}

type FundPart = "spent" | "left";

/** Standard: a bar under a tile's share. Decoration; the "74% of total" line says it in words. FUI does not draw it. */
function TileBar({ pct, tone: barTone, focused }: { pct: number; tone: string; focused?: boolean }) {
  const fill = Math.min(100, Math.max(0, pct));
  return (
    <span className={cx("bb-progress bb-split fui:hidden", focused && "is-focus")} style={{ "--bar-tone": barTone } as CSSProperties} aria-hidden>
      <span className={cx(focused && "is-hover")} style={{ width: `${fill}%`, "--pct": `${fill}%` } as CSSProperties} />
    </span>
  );
}

/**
 * Standard: the Total tile's bar, split into spent and left side by side. Like a split bar chart: hovering a part (or
 * the Spent or Left tile) widens it while the other closes up and dims, and the tile's figure reads out that part.
 */
function SplitTileBar({ parts, focus, onFocus }: { parts: { key: FundPart; share: number; tone: string }[]; focus: FundPart | null; onFocus: (part: FundPart | null) => void }) {
  const index = focus ? parts.findIndex((p) => p.key === focus) : -1;
  const widths = splitWidths(
    parts.map((p) => p.share),
    index >= 0 ? index : null,
  );
  let offset = 0;
  return (
    <span className={cx("bb-progress bb-split bb-fund__split fui:hidden", index >= 0 && "is-focus")} aria-hidden onMouseLeave={() => onFocus(null)}>
      {parts.map((p, i) => {
        const w = widths[i] ?? 0;
        const left = offset;
        offset += w;
        return (
          <span
            key={p.key}
            className={cx(index === i && "is-hover")}
            onMouseEnter={() => onFocus(p.key)}
            style={{ left: `${left}%`, width: `${w}%`, "--pct": `${w}%`, "--bar-tone": p.tone } as CSSProperties}
          />
        );
      })}
    </span>
  );
}

/**
 * A fund at a glance: total, spent and left, then each budget head with its bar.
 * Spec: design/components/standard/FundSummary.
 */
export function FundSummary({
  name,
  entity,
  kind,
  totalPoisha,
  spentPoisha,
  heads,
  closedThrough,
  reopenHref,
  onViewAll,
  onOpenHead,
  loading = false,
  error,
  onRetry,
  emptyAction,
  className,
}: FundSummaryProps) {
  const left = totalPoisha - spentPoisha;
  const over = left < 0;
  // The split bar hover: the part (spent or left) under the pointer, and the budget head under it.
  const [focus, setFocus] = useState<FundPart | null>(null);
  const [headFocus, setHeadFocus] = useState<string | null>(null);
  const EntityIcon = entity ? ENTITY[entity].icon : Wallet;
  const meta = [entity && ENTITY[entity].name, kind].filter(Boolean).join(" · ");

  const head = (
    <div className="bb-panel__head flex-wrap">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="bb-icon-tile bb-icon-tile--sm" style={tone("var(--accent)")} aria-hidden>
          <EntityIcon className="bb-ico" aria-hidden />
        </span>
        <span className="bb-label">{name}</span>
        {meta && <span className="bb-panel__meta bb-muted type-meta">{meta}</span>}
      </span>
      {onViewAll && (
        // In bb-panel__actions, as Panel's actions, so FUI draws it as the info bar's chip.
        <span className="bb-panel__actions flex items-center">
          <Button variant="ghost" size="sm" onClick={onViewAll} aria-label={`View all of ${name}`}>
            View all
            <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
          </Button>
        </span>
      )}
    </div>
  );

  const sectionClass = cx("bb-panel bb-fund bb-cut @container w-full", className);

  if (loading) {
    return (
      <section className={sectionClass} aria-label={name}>
        {head}
        <LoadingRegion label="Loading fund" className="flex flex-col">
          <div className="bb-fund__figures grid-cols-1 @[24rem]:grid-cols-2 @[32rem]:grid-cols-3">
            {["Total", "Spent", "Left"].map((label, i) => (
              <div key={label} className={cx("bb-fund__figure gap-2", i === 2 && "@[24rem]:col-span-2 @[32rem]:col-span-1")}>
                <Skeleton width="40%" height={10} />
                <Skeleton width="75%" height={20} />
              </div>
            ))}
          </div>
          <div className="bb-fund__heads">
            <SkeletonItem />
            <SkeletonItem />
            <SkeletonItem />
          </div>
        </LoadingRegion>
      </section>
    );
  }

  if (error) {
    return (
      <section className={sectionClass} aria-label={name}>
        {head}
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not load this fund"
          action={
            onRetry ? (
              <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {error}
        </EmptyState>
      </section>
    );
  }

  return (
    <section className={sectionClass} aria-label={name}>
      {head}
      <div className="bb-fund__figures grid-cols-1 @[24rem]:grid-cols-2 @[32rem]:grid-cols-3">
        <div className="bb-fund__figure min-w-0">
          {/* The readout: the total, or the hovered part (its label, share and amount roll in). */}
          <span className="bb-label flex items-center gap-1.5">
            <Wallet className="bb-ico" aria-hidden />
            {focus === "spent" ? "Spent" : focus === "left" ? "Left" : "Total"}
          </span>
          {focus ? (
            <small className="bb-fund__pct">
              <RollingNumber value={`${fundPct(focus === "spent" ? spentPoisha : Math.max(0, left), totalPoisha)}%`} /> of total
            </small>
          ) : null}
          <b className="tabular-nums [overflow-wrap:anywhere]">
            <RollingNumber value={formatTakaExact(focus === "spent" ? spentPoisha : focus === "left" ? Math.max(0, left) : totalPoisha)} id={`fund:${name}:total`} />
          </b>
          {/* Standard: the whole, split into what is spent and what is left, side by side in the two tiles' colours. */}
          <SplitTileBar
            focus={focus}
            onFocus={setFocus}
            parts={
              over
                ? [{ key: "spent", share: 100, tone: "var(--danger)" }]
                : [
                    { key: "spent", share: spentPoisha, tone: "var(--attention)" },
                    { key: "left", share: Math.max(0, left), tone: "var(--accent)" },
                  ]
            }
          />
        </div>
        <div className="bb-fund__figure min-w-0" onMouseEnter={() => setFocus("spent")} onMouseLeave={() => setFocus(null)}>
          <span className="bb-label flex items-center gap-1.5">
            <ReceiptText className="bb-ico" aria-hidden />
            Spent
          </span>
          <b className="tabular-nums [overflow-wrap:anywhere]"><RollingNumber value={formatTakaExact(spentPoisha)} id={`fund:${name}:spent`} /></b>
          <small className="bb-fund__pct">{fundPct(spentPoisha, totalPoisha)}% of total</small>
          <TileBar pct={fundPct(spentPoisha, totalPoisha)} tone="var(--attention)" focused={focus === "spent"} />
        </div>
        <div
          onMouseEnter={() => (over ? undefined : setFocus("left"))}
          onMouseLeave={() => setFocus(null)}
          className={cx(
            "bb-fund__figure min-w-0 @[24rem]:col-span-2 @[32rem]:col-span-1",
            over ? "bg-danger-soft" : "bg-accent-soft",
          )}
        >
          <span className={cx("bb-label flex items-center gap-1.5", over ? "text-danger" : "text-accent-text")}>
            {over ? <CircleAlert className="bb-ico" aria-hidden /> : <Banknote className="bb-ico" aria-hidden />}
            {over ? "Over by" : "Left"}
          </span>
          <b className={cx("tabular-nums [overflow-wrap:anywhere]", over && "text-danger")}><RollingNumber value={formatTakaExact(Math.abs(left))} id={`fund:${name}:left`} /></b>
          <small className={cx("bb-fund__pct", over && "text-danger")}>
            {fundPct(Math.abs(left), totalPoisha)}% {over ? "over" : "of total"}
          </small>
          <TileBar pct={fundPct(Math.abs(left), totalPoisha)} tone={over ? "var(--danger)" : "var(--accent)"} focused={focus === "left"} />
        </div>
      </div>
      {heads.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No budget heads yet" action={emptyAction}>
          Add heads such as salary, equipment and travel to track spending against them.
        </EmptyState>
      ) : (
        // Hovering a head (its row is a link over the bar) focuses it: the other heads dim, its bar deepens.
        <ul className={cx("bb-fund__heads m-0 list-none", headFocus && "is-focus")} aria-label="Budget heads" onMouseLeave={() => setHeadFocus(null)}>
          {heads.map((h) => {
            const linkClass =
              "absolute -inset-x-2 -inset-y-1.5 rounded-control hover:bg-text/5 focus-visible:shadow-focus focus-visible:outline-none";
            const linkLabel = `${h.name} transactions`;
            return (
              <li
                key={h.id}
                className={cx("bb-fund__head relative", headFocus === h.id && "is-hover")}
                onMouseEnter={() => setHeadFocus(h.id)}
                onFocus={() => setHeadFocus(h.id)}
                onBlur={() => setHeadFocus(null)}
              >
                <SegmentBar
                  label={h.name}
                  used={h.spentPoisha}
                  total={h.allocatedPoisha}
                  formatValue={formatTakaExact}
                  icon={h.icon ?? budgetHeadIcon(h.name)}
                />
                {h.href ? (
                  <a className={linkClass} href={h.href} aria-label={linkLabel} />
                ) : onOpenHead ? (
                  <button
                    type="button"
                    className={cx(linkClass, "cursor-pointer")}
                    aria-label={linkLabel}
                    onClick={() => onOpenHead(h)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {closedThrough && (
        <div className="bb-panel__foot bb-fund__lock flex-wrap items-center justify-start">
          {/* Standard: a tag and the sentence. FUI: a readout strip (the lock, "Ledger closed", the month), a short note on the right. */}
          <StatusTag tone="neutral" icon={Lock} onPanel className="fui:hidden">
            Closed to {formatMonth(closedThrough)}
          </StatusTag>
          <span className="bb-fund__lockmark standard:hidden" aria-hidden>
            <Lock className="bb-ico" aria-hidden />
          </span>
          <span className="bb-fund__lockread standard:hidden">
            <span className="bb-fund__locklabel">Ledger closed </span>
            <span className="bb-fund__lockvalue">{formatMonth(closedThrough)}</span>
          </span>
          {reopenHref ? (
            // The viewer is a Superadmin: offer the action instead of telling them to ask someone.
            <a href={reopenHref} className="bb-fund__lockshort bb-fund__reopen bb-link">
              <LockOpen className="bb-ico" aria-hidden />
              Reopen a month
            </a>
          ) : (
            <>
              {/* FUI keeps this sentence for screen readers only (see bb-fund__locknote). */}
              <span className="bb-fund__locknote bb-muted type-meta">Earlier months change only if a Superadmin reopens them.</span>
              <span className="bb-fund__lockshort standard:hidden" aria-hidden>
                Superadmin to reopen
              </span>
            </>
          )}
        </div>
      )}
    </section>
  );
}
