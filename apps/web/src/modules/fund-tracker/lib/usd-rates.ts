"use client";

import { useEffect, useState } from "react";

/*
 * Exchange rates for one figure only: the "In the pipeline" card adds calls in many currencies, so it shows them
 * together in taka. Stored amounts are never converted; each call keeps its own currency everywhere else.
 *
 * Rates come from open.er-api.com (free, no key, updated daily), are kept in this browser for 12 hours, and fall back
 * to the last rates saved here. Until any rates are known the card shows the per-currency totals as before.
 */

/** Units of each currency per 1 US dollar: { USD: 1, BDT: 125, EUR: 0.93 }. */
export type UsdRates = Record<string, number>;

const SOURCE = "https://open.er-api.com/v6/latest/USD";
const KEY = "bb.fx.usd";
const FRESH_MS = 12 * 60 * 60 * 1000;

interface Stored {
  at: number;
  rates: UsdRates;
}

function readStored(): Stored | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Stored;
    return data && typeof data.at === "number" && data.rates && typeof data.rates === "object" ? data : null;
  } catch {
    return null;
  }
}

/** Only finite, positive numbers from the response: it comes from outside and is not trusted. */
export function cleanRates(input: unknown): UsdRates | null {
  if (!input || typeof input !== "object") return null;
  const out: UsdRates = {};
  for (const [code, value] of Object.entries(input as Record<string, unknown>)) {
    if (/^[A-Z]{3}$/.test(code) && typeof value === "number" && Number.isFinite(value) && value > 0) out[code] = value;
  }
  return out.USD === 1 ? out : null;
}

/**
 * Totals per currency, in hundredths, added up in one currency (taka for the pipeline card), in its hundredths.
 * Null when a currency has no rate, so the card never shows a total that silently leaves a call out.
 */
export function totalIn(totals: readonly [string, number][], rates: UsdRates, target = "BDT"): number | null {
  const to = rates[target];
  if (!to) return null;
  let usd = 0;
  for (const [code, minor] of totals) {
    const rate = rates[code];
    if (!rate) return null;
    usd += minor / rate;
  }
  return Math.round(usd * to);
}

/** Today's rates to the US dollar, or null until they are known. */
export function useUsdRates(): UsdRates | null {
  const [rates, setRates] = useState<UsdRates | null>(null);
  useEffect(() => {
    const stored = readStored();
    if (stored) setRates(stored.rates);
    if (stored && Date.now() - stored.at < FRESH_MS) return;
    const controller = new AbortController();
    fetch(SOURCE, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { result?: string; rates?: unknown } | null) => {
        const next = body?.result === "success" ? cleanRates(body.rates) : null;
        if (!next) return;
        setRates(next);
        try {
          window.localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), rates: next } satisfies Stored));
        } catch {
          // Storage blocked: the rates still apply on this page.
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return rates;
}
