"use client";

import { useCallback, useRef, useState, type FocusEvent } from "react";
import { ApiError } from "@big-brain/api-client";

export type Validator = (value: string) => string | undefined;

/**
 * State for one text field with the design rules: validate when the person
 * leaves a field they changed, re-check on every change while an error shows
 * (so it clears as soon as it is fixed), and show server errors in place.
 * Spread `field.props` onto a TextField.
 */
export function useField(initial: string, validate: Validator) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | undefined>(undefined);
  const dirty = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  const validateRef = useRef(validate);
  validateRef.current = validate;

  const onValueChange = useCallback(
    (next: string) => {
      dirty.current = true;
      setValue(next);
      setError((current) => (current ? validateRef.current(next) : current));
    },
    [],
  );

  const onBlur = useCallback((event: FocusEvent<HTMLInputElement>) => {
    if (dirty.current) setError(validateRef.current(event.target.value));
  }, []);

  /** Validates now (on submit). Returns true when the value is fine. */
  const check = useCallback((): boolean => {
    const message = validateRef.current(value);
    setError(message);
    return !message;
  }, [value]);

  const focus = useCallback(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  return {
    value,
    setValue,
    error,
    setError,
    check,
    focus,
    props: { ref, value, error, onValueChange, onBlur },
  };
}

export type FieldState = ReturnType<typeof useField>;

/** Validates fields in order and focuses the first one that is wrong. */
export function checkAll(fields: FieldState[]): boolean {
  const results = fields.map((field) => field.check());
  const firstBad = results.indexOf(false);
  if (firstBad >= 0) fields[firstBad]?.focus();
  return firstBad < 0;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError("server_error", "Something went wrong. Try again in a moment.", 0);
}

/** Shows `details` from an invalid_input error on the matching fields. Returns true when one matched. */
export function applyFieldErrors(error: ApiError, fields: Record<string, FieldState>): boolean {
  if (error.code !== "invalid_input") return false;
  let matched = false;
  for (const [name, field] of Object.entries(fields)) {
    const message = error.details[name];
    if (typeof message === "string") {
      field.setError(message);
      if (!matched) field.focus();
      matched = true;
    }
  }
  return matched;
}
