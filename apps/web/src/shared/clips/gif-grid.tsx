"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ImageOff, RotateCcw } from "lucide-react";
import type { GifResult } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, SearchField, Skeleton, Spinner } from "@big-brain/ui";
import { api } from "@/shared/api/client";

type State =
  | { status: "loading" }
  | { status: "error"; notConfigured: boolean; message: string }
  | { status: "ready"; items: GifResult[]; nextOffset: number | null; more: "idle" | "busy" };

/** The GIF tab: trending GIFs, a search box, two columns of pictures and Load more. Picking one calls `onPick`. */
export function GifGrid({ onPick, onClose }: { onPick(gif: GifResult): void | Promise<void>; onClose(): void }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ status: "loading" });
  const [sending, setSending] = useState<string | null>(null);
  const run = useRef(0);

  const load = useCallback((q: string) => {
    const id = (run.current += 1);
    setState({ status: "loading" });
    api.chat
      .gifs({ q })
      .then((page) => id === run.current && setState({ status: "ready", items: page.items, nextOffset: page.nextOffset, more: "idle" }))
      .catch((error: unknown) => {
        if (id !== run.current) return;
        const details = (error as { details?: { notConfigured?: boolean } } | null)?.details;
        const message = error instanceof Error && error.message ? error.message : "Could not load GIFs. Check your connection and try again.";
        setState({ status: "error", notConfigured: Boolean(details?.notConfigured), message });
      });
  }, []);

  useEffect(() => load(query.trim()), [query, load]);

  const loadMore = () => {
    if (state.status !== "ready" || state.nextOffset === null || state.more === "busy") return;
    const id = run.current;
    setState({ ...state, more: "busy" });
    api.chat
      .gifs({ q: query.trim(), offset: state.nextOffset })
      .then((page) =>
        setState((current) =>
          id === run.current && current.status === "ready"
            ? { status: "ready", items: [...current.items, ...page.items.filter((g) => !current.items.some((x) => x.id === g.id))], nextOffset: page.nextOffset, more: "idle" }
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
      <SearchField label="Search GIFs" placeholder="Search GIFs" onSearch={setQuery} className="min-w-0" />
      <div className="max-h-[56dvh] min-h-[200px] overflow-y-auto max-sm:max-h-[calc(100dvh-260px)]">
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
                <Button icon={RotateCcw} onClick={() => load(query.trim())}>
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
            Nothing found for &ldquo;{query.trim()}&rdquo;. Try another word.
          </EmptyState>
        ) : null}
        {state.status === "ready" && state.items.length > 0 ? (
          <>
            <ul className="m-0 list-none columns-2 gap-2 p-0 sm:columns-3" aria-label="GIFs">
              {state.items.map((gif) => (
                <li key={gif.id} className="mb-2 break-inside-avoid">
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
            {state.nextOffset !== null ? (
              <div className="flex justify-center py-2">
                <Button variant="secondary" onClick={loadMore} busy={state.more === "busy"} busyLabel="Loading...">
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <p className="bb-muted m-0 text-[12px]">GIFs by GIPHY</p>
    </div>
  );
}
