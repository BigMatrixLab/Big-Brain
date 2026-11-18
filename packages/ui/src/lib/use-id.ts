import { useId } from "react";

/** Stable id for label/description wiring; uses the caller's id when given. */
export function useFieldId(given?: string): string {
  const generated = useId();
  return given ?? `bb${generated.replace(/:/g, "")}`;
}
