/** The line the Log Book import writes for a card, by where the card stands. */
export function suggestionText(card: { reference: string; title: string; projectName: string; stage: "progress" | "review" | "done"; approvedBy: string | null }): string {
  const what = `${card.reference} ${card.title} (${card.projectName})`;
  if (card.stage === "progress") return `In progress: ${what}`;
  if (card.stage === "review") return `Done, waiting for review: ${what}`;
  return card.approvedBy ? `Done and approved by ${card.approvedBy}: ${what}` : `Done and approved: ${what}`;
}
