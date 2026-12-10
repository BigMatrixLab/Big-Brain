"use client";

import { useEffect, useState } from "react";
import { homeRoutes } from "@big-brain/shared";
import type { ChatCardLink } from "@big-brain/types";
import type { MessageCard } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { referenceCandidates } from "../lib/card-references";

/*
 * Card chips in chat. References found in message text are looked up in one batched request and remembered for
 * the session. Cards the person cannot open come back empty and stay plain text; "not found" is retried after a minute.
 */
const known = new Map<string, { card: MessageCard | null; at: number }>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
const RETRY_MS = 60_000;

function toCard(link: ChatCardLink): MessageCard {
  return { title: link.title, href: homeRoutes.board(link.projectId, link.reference), listName: link.listName, done: link.done };
}

function flush(): void {
  timer = undefined;
  const refs = [...waiting].slice(0, 20);
  refs.forEach((r) => waiting.delete(r));
  if (refs.length === 0) return;
  api.chat
    .cardLinks(refs)
    .then((links) => {
      const now = Date.now();
      for (const r of refs) known.set(r, { card: null, at: now });
      for (const link of links) known.set(link.reference.toUpperCase(), { card: toCard(link), at: now });
    })
    .catch(() => {
      // Leave them unknown: the next render asks again.
    })
    .finally(() => {
      listeners.forEach((l) => l());
      if (waiting.size > 0) timer = setTimeout(flush, 50);
    });
}

/** The chips for the references in `text`, or undefined while there are none known. */
export function useCardLinks(text: string): Record<string, MessageCard> | undefined {
  const [, bump] = useState(0);
  const refs = referenceCandidates(text);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const key = refs.join(",");
  useEffect(() => {
    const now = Date.now();
    let queued = false;
    for (const r of refs) {
      const entry = known.get(r);
      if (!entry || (entry.card === null && now - entry.at > RETRY_MS)) {
        if (!waiting.has(r)) {
          waiting.add(r);
          queued = true;
        }
      }
    }
    if (queued && timer === undefined) timer = setTimeout(flush, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the list
  }, [key]);
  let out: Record<string, MessageCard> | undefined;
  for (const r of refs) {
    const card = known.get(r)?.card;
    if (card) (out ??= {})[r] = card;
  }
  return out;
}
