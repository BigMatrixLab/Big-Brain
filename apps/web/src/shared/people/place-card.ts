export interface CardBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CardPlacement {
  left: number;
  top: number;
  above: boolean;
}

const EDGE = 8;
const GAP = 6;

/**
 * Where a hover card goes: under its anchor, aligned to the anchor's left edge, kept inside the viewport,
 * and flipped above the anchor when there is no room below.
 */
export function placeCard(anchor: CardBox, card: { width: number; height: number }, view: { width: number; height: number }): CardPlacement {
  const left = Math.round(Math.max(EDGE, Math.min(anchor.left, view.width - EDGE - card.width)));
  const below = anchor.top + anchor.height + GAP;
  const above = below + card.height > view.height - EDGE && anchor.top - GAP - card.height >= EDGE;
  const top = Math.round(above ? anchor.top - GAP - card.height : below);
  return { left, top, above };
}
