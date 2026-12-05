"use client";

import { useCallback, useState } from "react";
import {
  validateLibraryField,
  validateLibraryForm,
  type LibraryFormErrors,
  type LibraryFormField,
  type LibraryFormState,
} from "./library-form";

/**
 * Form state with validate-on-blur: a field shows its error after the person leaves it,
 * and the error clears as soon as the value is fixed.
 */
export function useLibraryForm(initial: LibraryFormState) {
  const [form, setForm] = useState<LibraryFormState>(initial);
  const [errors, setErrors] = useState<LibraryFormErrors>({});

  const set = useCallback(<K extends LibraryFormField>(field: K, value: LibraryFormState[K]) => {
    setForm((current) => {
      const next = { ...current, [field]: value };
      // Re-check only a field that already shows an error, so typing is never nagged.
      setErrors((shown) => (shown[field] === undefined ? shown : { ...shown, [field]: validateLibraryField(next, field) }));
      return next;
    });
  }, []);

  const blur = useCallback(
    (field: LibraryFormField) => {
      setErrors((shown) => ({ ...shown, [field]: validateLibraryField(form, field) }));
    },
    [form],
  );

  /** Checks every field; returns true when the form can be sent. */
  const validateAll = useCallback((): boolean => {
    const found = validateLibraryForm(form);
    setErrors(found);
    return Object.keys(found).length === 0;
  }, [form]);

  const reset = useCallback((next: LibraryFormState) => {
    setForm(next);
    setErrors({});
  }, []);

  return { form, errors, set, blur, validateAll, reset };
}

export type LibraryFormApi = ReturnType<typeof useLibraryForm>;
