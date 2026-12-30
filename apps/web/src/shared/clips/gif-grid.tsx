"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ImageOff, RotateCcw } from "lucide-react";
import type { GifResult } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, SearchField, Skeleton, Spinner, ToggleChip } from "@big-brain/ui";
import { api } from "@/shared/api/client";

type State =
  | { status: "loading" }
  | { status: "error"; notConfigured: boolean; message: string }
  | { status: "ready"; items: GifResult[]; nextPage: number | null; more: "idle" | "busy" };

/** One-press searches above the grid. The first is what the tab opens on; an empty search is what is trending. */
const QUICK = [
  { label: "Bangla", q: "bangla meme" },
  { label: "Natok", q: "bangla natok" },
  { label: "Bangla cinema", q: "bangla cinema" },
  { label: "Cricket", q: "bangladesh cricket" },
  { label: "Bollywood", q: "bollywood" },
  { label: "Hera Pheri", q: "hera pheri" },
  { label: "Trending", q: "" },
] as const;

/**
 * The GIF tab: a search box, quick searches, columns of pictures and Load more. Picking one calls `onPick`.
 * KLIPY's terms: the box says "Search KLIPY", and results stay in its order, nothing added or taken out (decision 0025).
 */
export function GifGrid({ onPick, onClose }: { onPick(gif: GifResult): void | Promise<void>; onClose(): void }) {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [quick, setQuick] = useState<(typeof QUICK)[number]>(QUICK[0]);
  // What is typed wins; clearing it goes back to the quick search.
  const search = query.trim() || quick.q;
  const [state, setState] = useState<State>({ status: "loading" });
  const [sending, setSending] = useState<string | null>(null);
  const run = useRef(0);

  const load = useCallback((q: string) => {
    const id = (run.current += 1);
    setState({ status: "loading" });
    api.chat
      .gifs({ q })
      .then((page) => id === run.current && setState({ status: "ready", items: page.items, nextPage: page.nextPage, more: "idle" }))
      .catch((error: unknown) => {
        if (id !== run.current) return;
        const details = (error as { details?: { notConfigured?: boolean } } | null)?.details;
        const message = error instanceof Error && error.message ? error.message : "Could not load GIFs. Check your connection and try again.";
        setState({ status: "error", notConfigured: Boolean(details?.notConfigured), message });
      });
  }, []);

  useEffect(() => load(search), [search, load]);

  const loadMore = () => {
    if (state.status !== "ready" || state.nextPage === null || state.more === "busy") return;
    const id = run.current;
    setState({ ...state, more: "busy" });
    api.chat
      .gifs({ q: search, page: state.nextPage })
      .then((page) =>
        setState((current) =>
          id === run.current && current.status === "ready"
            ? { status: "ready", items: [...current.items, ...page.items], nextPage: page.nextPage, more: "idle" }
            : current,
        ),
      )
      .catch(() => setState((current) => (current.status === "ready" ? { ...current, more: "idle" } : current)));
  };

  const pick = async (gif: GifResult) => {
    if (sending) return;
    setSending(gif.id);
    try {
      await onPick(gif);
      onClose();
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <SearchField label="Search KLIPY" placeholder="Search KLIPY" value={typed} onValueChange={setTyped} onSearch={setQuery} maxLength={100} className="min-w-0" />
      <div role="group" aria-label="Quick searches" className="flex flex-wrap gap-1.5">
        {QUICK.map((entry) => (
          <ToggleChip
            key={entry.label}
            label={entry.label}
            className="pointer-coarse:min-h-11 pointer-coarse:px-3"
            selected={!query.trim() && quick === entry}
            onSelectedChange={() => {
              setQuick(entry);
              setTyped("");
              setQuery("");
            }}
          />
        ))}
      </div>
      <div className="max-h-[56dvh] min-h-[200px] overflow-y-auto max-sm:max-h-[calc(100dvh-370px)]">
        {state.status === "loading" ? (
          <LoadingRegion label="Loading GIFs" className="grid grid-cols-2 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} shape="block" width="100%" height={90 + (i % 3) * 30} />
            ))}
          </LoadingRegion>
        ) : null}
        {state.status === "error" ? (
          <EmptyState
            icon={state.notConfigured ? ImageOff : CircleAlert}
            title={state.notConfigured ? "GIFs are not set up yet" : "Could not load GIFs"}
            alert={!state.notConfigured}
            headingLevel={3}
            action={
              state.notConfigured ? undefined : (
                <Button icon={RotateCcw} onClick={() => load(search)}>
                  Retry
                </Button>
              )
            }
          >
            {state.notConfigured ? "Ask an admin to add the GIF library key. Memes still work." : state.message}
          </EmptyState>
        ) : null}
        {state.status === "ready" && state.items.length === 0 ? (
          <EmptyState icon={ImageOff} title="No GIFs match" headingLevel={3}>
            Nothing found for &ldquo;{query.trim() || quick.label}&rdquo;. Try another word.
          </EmptyState>
        ) : null}
        {state.status === "ready" && state.items.length > 0 ? (
          <>
            <ul className="m-0 list-none columns-2 gap-2 p-0 sm:columns-3" aria-label="GIFs">
              {state.items.map((gif, i) => (
                <li key={`${gif.id}-${i}`} className="mb-2 break-inside-avoid">
                  <button
                    type="button"
                    className="relative block w-full cursor-pointer overflow-hidden rounded-card border-0 bg-surface-raised p-0 focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-60"
                    aria-label={`Send GIF: ${gif.title}`}
                    title={gif.title}
                    disabled={sending !== null}
                    onClick={() => void pick(gif)}
                  >
                    {/* The GIF library's own pictures; a plain img keeps the animation. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={gif.previewUrl} alt="" loading="lazy" width={gif.width} height={gif.height} className="block h-auto w-full" />
                    {sending === gif.id ? (
                      <span className="absolute inset-0 grid place-content-center bg-surface/60">
                        <Spinner label="Sending GIF" />
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
            {state.nextPage !== null ? (
              <div className="flex justify-center py-2">
                <Button variant="secondary" onClick={loadMore} busy={state.more === "busy"} busyLabel="Loading...">
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <p className="bb-muted m-0 pb-4 text-[12px]">Powered by KLIPY</p>
    </div>
  );
}
