"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { CURRENCY_COUNTRIES, DEFAULT_CURRENCY, currencyEntry } from "@big-brain/shared";
import { Menu, cx } from "@big-brain/ui";

export interface CurrencyPickerProps {
  /** ISO 4217 code, "BDT". */
  value: string;
  onValueChange: (code: string) => void;
  /** Names the button for screen readers, "Currency of the expected amount". */
  label?: string;
  invalid?: boolean;
  className?: string;
}

/**
 * The currency as a searchable menu of every country, with its flag, like the country menu of the phone field. Search by
 * country, currency name or code ("Japan", "euro", "JPY"). Countries that share a currency (the euro, the US dollar)
 * each have a row; picking any of them sets the same code.
 */
export function CurrencyPicker({ value, onValueChange, label = "Currency", invalid, className }: CurrencyPickerProps) {
  const [iso, setIso] = useState(() => currencyEntry(value)?.iso ?? "BD");

  // Follow the parent when it sets another currency (a reset, or a saved call loading).
  useEffect(() => {
    setIso((current) => (CURRENCY_COUNTRIES.some((c) => c.iso === current && c.code === value) ? current : (currencyEntry(value)?.iso ?? current)));
  }, [value]);

  const shown = currencyEntry(value) ?? currencyEntry(DEFAULT_CURRENCY)!;
  const shownIso = CURRENCY_COUNTRIES.some((c) => c.iso === iso && c.code === value) ? iso : shown.iso;

  return (
    <Menu
      label="Currency"
      searchPlaceholder="Search countries or currencies"
      className="bb-phone__menu bb-currency__menu"
      items={CURRENCY_COUNTRIES.map((c) => ({
        id: c.iso,
        kind: "radio" as const,
        checked: c.iso === shownIso,
        label: `${c.country} ${c.code}`,
        description: c.name,
        leading: <Flag iso={c.iso} />,
        onSelect: () => {
          setIso(c.iso);
          onValueChange(c.code);
        },
      }))}
      trigger={
        <button type="button" className={cx("bb-phone__country bb-currency__button", invalid && "is-error", className)} aria-label={`${label}: ${shown.name}, ${shown.code}. Change currency`}>
          <Flag iso={shownIso} />
          <span className="bb-phone__dial">{shown.code}</span>
          <ChevronDown className="bb-ico" aria-hidden />
        </button>
      }
    />
  );
}

/** The country's flag, from public/flags (copied from country-flag-icons by scripts/sync-themes.mjs). */
function Flag({ iso }: { iso: string }) {
  // Decorative: the name and code are in the text beside it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="bb-phone__flag" src={`/flags/${iso}.svg`} alt="" aria-hidden width={21} height={14} loading="lazy" decoding="async" />;
}
