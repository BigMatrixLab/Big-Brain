"use client";

import Link from "next/link";
import { PenLine, RefreshCw, TriangleAlert } from "lucide-react";
import type { DocumentSignerOption } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Note, Select, Skeleton } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { lacksSignature, signerLabel } from "../lib/signers";

export interface SignedBySelectProps {
  /** The signers list from `useSigners`. */
  signers: ResourceResult<DocumentSignerOption[]>;
  /** The signer in force (the choice, or the default). Null while loading or when the list is empty. */
  selected: DocumentSignerOption | null;
  onChange: (userId: string) => void;
}

/**
 * "Signed by": the Superadmins who can sign, shown as name and designation. Choosing one fills the name,
 * designation and signature on the page. Loading, error (Retry) and empty states are handled here.
 */
export function SignedBySelect({ signers, selected, onChange }: SignedBySelectProps) {
  if (signers.status === "loading") {
    return (
      <LoadingRegion label="Loading signers" className="flex flex-col gap-1.5">
        <Skeleton shape="block" height={14} width={80} />
        <Skeleton shape="block" height={44} />
      </LoadingRegion>
    );
  }
  if (signers.status === "error") {
    return (
      <Alert
        tone="danger"
        title="Could not load who can sign"
        actions={
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={signers.reload}>
            Retry
          </Button>
        }
      >
        {signers.error.message} The document keeps its default signer until this loads.
      </Alert>
    );
  }
  if (signers.data.length === 0) {
    return <Note>No Superadmin can sign yet, so the document uses the default signer for its entity.</Note>;
  }
  return (
    <div className="flex flex-col gap-2">
      <Select
        id="issue-signed-by"
        label="Signed by"
        icon={PenLine}
        value={selected?.userId ?? ""}
        options={signers.data.map((s) => ({ value: s.userId, label: signerLabel(s) }))}
        hint="Only Superadmins can sign. Their name, designation and signature fill in on the page."
        onChange={(event) => onChange(event.target.value)}
      />
      {selected && lacksSignature(selected) ? (
        <Alert tone="attention" icon={TriangleAlert} title="No signature uploaded">
          {selected.name} has not uploaded a signature yet. The document will print with a blank signature line. They can add one in{" "}
          <Link href={routes.settings()} className="bb-link">
            Settings
          </Link>
          .
        </Alert>
      ) : null}
    </div>
  );
}
