import type { MeetingActionItem, MeetingItemCardResult } from "@big-brain/types";

/** Puts the cards that were made onto their action items. */
export function withCards(items: MeetingActionItem[], made: readonly MeetingItemCardResult[]): MeetingActionItem[] {
  const byItem = new Map(made.map((m) => [m.itemId, m]));
  return items.map((item) => {
    const card = byItem.get(item.id);
    return card ? { ...item, card: { id: card.cardId, reference: card.reference, projectId: card.projectId } } : item;
  });
}

/** Items that can still become a card. */
export const unconverted = (items: readonly MeetingActionItem[]): MeetingActionItem[] => items.filter((i) => !i.card);
