import { useCallback, useRef, useState } from "react";

/**
 * Value that works both controlled (`value`) and uncontrolled (`defaultValue`).
 * Returns the current value and a setter that updates internal state only when
 * uncontrolled; callers still report every change through their own callbacks.
 */
export function useControllableValue<T>(value: T | undefined, defaultValue: T): [T, (next: T) => void] {
  const controlled = useRef(value !== undefined).current;
  const [inner, setInner] = useState<T>(defaultValue);
  const current = controlled ? (value as T) : inner;
  const set = useCallback(
    (next: T) => {
      if (!controlled) setInner(next);
    },
    [controlled],
  );
  return [current, set];
}

/**
 * Validate on blur, then re-check on every change once an error has shown, so
 * the message clears the moment the value is fixed (TextField README).
 */
export function useBlurValidation<T>(validate: ((value: T) => string | undefined) | undefined) {
  const [message, setMessage] = useState<string | undefined>(undefined);
  const onBlurCheck = useCallback(
    (value: T) => {
      if (validate) setMessage(validate(value));
    },
    [validate],
  );
  const onChangeCheck = useCallback(
    (value: T) => {
      // Only re-check while an error is showing; never before the first blur.
      if (validate && message !== undefined) setMessage(validate(value));
    },
    [validate, message],
  );
  return { message, onBlurCheck, onChangeCheck };
}
