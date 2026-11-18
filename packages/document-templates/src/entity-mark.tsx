import type { CSSProperties } from "react";
import type { EntityId } from "@big-brain/types";
import { LETTERHEADS } from "./document-page";

export interface EntityMarkProps {
  entityId: EntityId;
  /** Pixel size of the square. Default 40. */
  size?: number;
  className?: string;
}

/**
 * The entity's mark for app screens (the verify page): the same monogram as the
 * letterhead, coloured with the app's accent tokens so it reads in every theme.
 * Decorative: always show the entity name next to it.
 */
export function EntityMark({ entityId, size = 40, className }: EntityMarkProps) {
  const letterhead = LETTERHEADS[entityId];
  const solid = letterhead.markStyle === "solid";
  const style: CSSProperties = {
    width: size,
    height: size,
    display: "inline-grid",
    placeItems: "center",
    flex: "none",
    borderRadius: "var(--radius-md, 0px)",
    fontWeight: 700,
    fontSize: Math.round(size * 0.3),
    letterSpacing: "0.04em",
    lineHeight: 1,
    background: solid ? "var(--accent)" : "transparent",
    color: solid ? "var(--on-accent)" : "var(--accent-text)",
    border: solid ? "none" : "2px solid var(--accent)",
  };
  return (
    <span className={className} style={style} aria-hidden>
      {letterhead.monogram}
    </span>
  );
}
