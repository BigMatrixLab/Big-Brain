"use client";

import { forwardRef, useEffect, useId, useState, type ClipboardEvent, type FocusEvent } from "react";
import { ChevronDown, Phone } from "lucide-react";
import { Field, Menu, cx, fieldDescribedBy, inputToneClass, fieldTone } from "@big-brain/ui";
import { DIAL_COUNTRIES, joinPhone, splitPhone, type DialCountry } from "./countries";

export interface PhoneFieldProps {
  label?: string;
  optional?: boolean;
  /** The whole number, "+880 1712 345678", or "" when none. */
  value: string;
  onValueChange: (value: string) => void;
  /** Called with the whole number as `target.value`, so blur checks see the calling code too. */
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  name?: string;
  className?: string;
}

/**
 * A phone number as two parts: the country (a searchable menu showing its
 * flag and calling code, such as "+880") and then the number. The value stays one string,
 * "+880 1712 345678", so forms and the API are unchanged.
 */
export const PhoneField = forwardRef<HTMLInputElement, PhoneFieldProps>(function PhoneField(
  { label = "Phone", optional, value, onValueChange, onBlur, error, hint, placeholder = "1712 345678", name, className },
  ref,
) {
  const id = useId();
  const [country, setCountry] = useState<DialCountry>(() => splitPhone(value).country);
  const [national, setNational] = useState(() => splitPhone(value).national);

  // Follow the parent when it sets a different number (a reset, or the saved profile loading).
  useEffect(() => {
    if (value === joinPhone(country, national)) return;
    const parts = splitPhone(value, country);
    setCountry(parts.country);
    setNational(parts.national);
    // Only an outside change of `value` should re-split.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const emit = (nextCountry: DialCountry, nextNational: string) => {
    setCountry(nextCountry);
    setNational(nextNational);
    onValueChange(joinPhone(nextCountry, nextNational));
  };

  const type = (raw: string) => {
    // A full number with its code ("+49 30 1234567") picks the country as well.
    if (raw.trim().startsWith("+")) {
      const parts = splitPhone(raw, country);
      emit(parts.country, parts.national);
      return;
    }
    emit(country, raw.replace(/[^\d\s()-]/g, ""));
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!text.trim().startsWith("+")) return;
    event.preventDefault();
    type(text);
  };

  const tone = fieldTone({ error });
  return (
    <Field label={label} optional={optional} hint={hint} error={error} htmlFor={id} className={className}>
      <div className="bb-phone">
        <Menu
          label="Country calling code"
          searchPlaceholder="Search countries or codes"
          className="bb-phone__menu"
          items={DIAL_COUNTRIES.map((c) => ({
            id: c.iso,
            kind: "radio" as const,
            checked: c.iso === country.iso,
            label: `${c.name} +${c.dial}`,
            leading: <Flag iso={c.iso} />,
            onSelect: () => emit(c, national),
          }))}
          trigger={
            <button type="button" className={cx("bb-phone__country", error && "is-error")} aria-label={`Country: ${country.name}, +${country.dial}. Change country`}>
              <Flag iso={country.iso} />
              <span className="bb-phone__dial">+{country.dial}</span>
              <ChevronDown className="bb-ico" aria-hidden />
            </button>
          }
        />
        <div className="bb-control min-w-0 flex-1">
          <Phone className="bb-ico" aria-hidden />
          <input
            ref={ref}
            id={id}
            className={cx("bb-input", inputToneClass(tone))}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            name={name}
            placeholder={placeholder}
            value={national}
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldDescribedBy(id, { error, hint })}
            onChange={(event) => type(event.currentTarget.value)}
            onPaste={onPaste}
            onBlur={(event) => {
              const whole = joinPhone(country, national);
              // Blur checks read target.value; give them the whole number, not just the local part.
              onBlur?.({ ...event, target: { ...event.target, value: whole } } as FocusEvent<HTMLInputElement>);
            }}
          />
        </div>
      </div>
    </Field>
  );
});

/** The country's flag, from public/flags (copied from country-flag-icons by scripts/sync-themes.mjs). */
function Flag({ iso }: { iso: string }) {
  // Decorative: the name and code are in the text beside it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="bb-phone__flag" src={`/flags/${iso}.svg`} alt="" aria-hidden width={21} height={14} loading="lazy" decoding="async" />;
}