"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import type { Board, CardDetail } from "@big-brain/types";
import { cardToPrompt } from "@big-brain/shared";
import { Button, Modal, TextArea, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";

/**
 * "Copy as prompt": the whole card as one text for an AI coding agent (cardToPrompt in packages/shared). Pass a card
 * you already have, or an id to fetch (the board only holds summaries). Where the browser refuses the clipboard,
 * the text opens in a box to copy by hand. `dialog` must be rendered once next to the caller.
 */
export function useCopyCardPrompt(board: Board): { copyPrompt: (card: CardDetail | string) => Promise<void>; dialog: ReactNode } {
  const { toast } = useToast();
  const [fallback, setFallback] = useState<{ ref: string; text: string } | null>(null);

  const copyPrompt = useCallback(
    async (input: CardDetail | string) => {
      let card: CardDetail;
      try {
        card = typeof input === "string" ? await api.projects.card(input) : input;
      } catch (err) {
        toast({ tone: "danger", title: "Could not copy the card", description: err instanceof Error ? err.message : undefined });
        return;
      }
      const origin = window.location.origin;
      const text = cardToPrompt(card, {
        projectName: board.project.name,
        laneName: board.lanes.find((l) => l.id === card.laneId)?.name ?? "Unknown",
        cardUrl: `${origin}${routes.board(board.project.id, card.ref)}`,
        sourceUrl: card.source?.conversationName ? `${origin}${routes.chat(card.source.conversationId)}` : null,
      });
      try {
        await navigator.clipboard.writeText(text);
        toast({ title: "Card copied as a prompt", description: `${card.ref} ${card.title}` });
      } catch {
        setFallback({ ref: card.ref, text });
      }
    },
    [board, toast],
  );

  const dialog = (
    <Modal open={fallback !== null} onClose={() => setFallback(null)} title={fallback ? `Copy ${fallback.ref} as a prompt` : "Copy as a prompt"} icon={Copy} className="w-[640px]">
      {fallback ? (
        <div className="flex flex-col gap-3 p-4">
          <p className="type-meta m-0 text-text-muted">Your browser did not allow copying. Select the text below and copy it.</p>
          <TextArea label="Prompt" value={fallback.text} readOnly rows={14} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex justify-end">
            <Button onClick={() => setFallback(null)}>Close</Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
  return { copyPrompt, dialog };
}
