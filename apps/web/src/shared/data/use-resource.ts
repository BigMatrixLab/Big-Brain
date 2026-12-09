"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, getMockSettings, subscribeMockSettings } from "@big-brain/api-client";

export type Resource<T> =
  | { status: "loading"; data: undefined; error: undefined }
  | { status: "error"; data: undefined; error: ApiError }
  | { status: "ready"; data: T; error: undefined };

export type ResourceResult<T> = Resource<T> & {
  /** Loads again (for Retry buttons). */
  reload: () => void;
  /** Replaces the loaded data, for optimistic updates after a write. */
  setData: (update: T | ((current: T) => T)) => void;
};

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError("server_error", "Something went wrong. Try again in a moment.", 0);
}

function mockKey(): string {
  const s = getMockSettings();
  return `${s.scenario}:${s.viewerId}`;
}

/**
 * Loads data through the API client and tracks loading, error and ready.
 * Reloads when `deps` change, and when the mock scenario or viewer changes,
 * so the mock panel shows every page state without a refresh.
 *
 *   const projects = useResource(() => api.projects.list(), []);
 *   if (projects.status === "loading") return <Skeleton />;
 */
export interface ResourceOptions {
  /**
   * reload() keeps the loaded data on screen while it loads again, and keeps it if that load fails: for lists that
   * refresh in the background (the chat sidebar), which must never flash empty. A change of `deps` still starts over.
   */
  keepOnReload?: boolean;
}

export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[], options: ResourceOptions = {}): ResourceResult<T> {
  const [state, setState] = useState<Resource<T>>({ status: "loading", data: undefined, error: undefined });
  const [attempt, setAttempt] = useState(0);
  const key = useSyncExternalStore(subscribeMockSettings, mockKey, mockKey);
  const loadRef = useRef(load);
  loadRef.current = load;
  const keep = options.keepOnReload ?? false;
  const lastInputs = useRef<readonly unknown[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const inputs = [...deps, key];
    const before = lastInputs.current;
    lastInputs.current = inputs;
    // Only reload() ran this (the inputs are the same): the data on screen stays until the new data is in.
    const quiet = keep && before !== null && before.length === inputs.length && before.every((v, i) => Object.is(v, inputs[i]));
    if (!quiet) setState({ status: "loading", data: undefined, error: undefined });
    else setState((current) => (current.status === "ready" ? current : { status: "loading", data: undefined, error: undefined }));
    loadRef
      .current()
      .then((data) => !cancelled && setState({ status: "ready", data, error: undefined }))
      .catch((error: unknown) => {
        if (cancelled) return;
        setState((current) => (quiet && current.status === "ready" ? current : { status: "error", data: undefined, error: toApiError(error) }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const setData = useCallback((update: T | ((current: T) => T)) => {
    setState((current) => {
      if (current.status !== "ready") return current;
      const data = typeof update === "function" ? (update as (c: T) => T)(current.data) : update;
      return { status: "ready", data, error: undefined };
    });
  }, []);

  return { ...state, reload, setData } as ResourceResult<T>;
}

export interface ActionState {
  busy: boolean;
  error: ApiError | null;
}

/**
 * Runs a write and tracks busy and error. Returns the result, or undefined
 * when it failed (the error is in state, so forms can show it).
 *
 *   const [submit, { busy, error }] = useAction((input: Draft) => api.logBook.submit(input));
 */
export function useAction<A extends unknown[], R>(
  run: (...args: A) => Promise<R>,
): [(...args: A) => Promise<R | undefined>, ActionState & { reset: () => void }] {
  const [state, setState] = useState<ActionState>({ busy: false, error: null });
  const runRef = useRef(run);
  runRef.current = run;
  const busyRef = useRef(false);

  const execute = useCallback(async (...args: A) => {
    if (busyRef.current) return undefined; // block double submits
    busyRef.current = true;
    setState({ busy: true, error: null });
    try {
      const result = await runRef.current(...args);
      setState({ busy: false, error: null });
      return result;
    } catch (error) {
      setState({ busy: false, error: toApiError(error) });
      return undefined;
    } finally {
      busyRef.current = false;
    }
  }, []);

  const reset = useCallback(() => setState({ busy: false, error: null }), []);
  return [execute, { ...state, reset }];
}
