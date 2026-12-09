"use client";

import { useMemo } from "react";
import type { DocumentSignerOption } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource, type ResourceResult } from "@/shared/data/use-resource";
import { chooseSigner } from "./signers";

/** The Superadmins who can sign (GET /v1/documents/signers), and the one selected given the issuer's pick. */
export function useSigners(wantedId: string | null, viewerId: string | null): { list: ResourceResult<DocumentSignerOption[]>; selected: DocumentSignerOption | null } {
  const list = useResource(() => api.documents.signers(), []);
  const selected = useMemo(() => (list.status === "ready" ? chooseSigner(list.data, wantedId, viewerId) : null), [list.status, list.data, wantedId, viewerId]);
  return { list, selected };
}
