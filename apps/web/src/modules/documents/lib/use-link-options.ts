"use client";

import { useEffect, useState } from "react";
import type { SelectOption } from "@big-brain/ui";
import { api } from "@/shared/api/client";

export interface LinkOptions {
  projects: SelectOption[];
  /** Null when this person cannot read the Fund tracker (it is for Superadmins), so the field is left out. */
  opportunities: SelectOption[] | null;
  loading: boolean;
}

const byLabel = (a: SelectOption, b: SelectOption) => a.label.localeCompare(b.label);

/** Projects and funding calls to link a document to. A failed load leaves the list empty rather than blocking the form. */
export function useLinkOptions(): LinkOptions {
  const [state, setState] = useState<LinkOptions>({ projects: [], opportunities: null, loading: true });
  useEffect(() => {
    let cancelled = false;
    const projects = api.projects
      .list()
      .then((rows) => rows.filter((p) => !p.archivedAt).map((p) => ({ value: p.id, label: p.name })).sort(byLabel))
      .catch(() => [] as SelectOption[]);
    const opportunities = api.fundTracker
      .list()
      .then((rows) => rows.map((o) => ({ value: o.id, label: `${o.title} (${o.funder})` })).sort(byLabel))
      .catch(() => null);
    void Promise.all([projects, opportunities]).then(([p, o]) => {
      if (!cancelled) setState({ projects: p, opportunities: o, loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
