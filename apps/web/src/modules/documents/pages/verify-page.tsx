"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, CircleAlert, CircleCheck, CircleX, Lock, RotateCcw, Search, SearchX } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { DocumentVerification } from "@big-brain/types";
import { EntityMark } from "@big-brain/document-templates";
import { Button, EmptyState, LoadingRegion, Skeleton, SkeletonText, StatusTag, TextField } from "@big-brain/ui";
import { MockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";

const REF_PATTERN = /^[A-Za-z]{3}\/[A-Za-z]{2,4}\/\d{4}\/\d{1,6}$/;

function refError(value: string): string | undefined {
  const ref = value.trim();
  if (!ref) return "Enter the reference number printed at the bottom of the document.";
  if (!REF_PATTERN.test(ref)) return "Reference numbers look like BMS/HR/2026/0142. Check for missing slashes.";
  return undefined;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-separator py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="bb-label m-0 sm:w-36 sm:flex-none">{label}</dt>
      <dd className="m-0 min-w-0 type-ui">{children}</dd>
    </div>
  );
}

function Result({ result }: { result: DocumentVerification }) {
  const revoked = result.status === "revoked";
  const Icon = revoked ? CircleX : CircleCheck;
  return (
    <section
      aria-labelledby="verify-result"
      className={`bb-panel bb-cut flex flex-col gap-4 p-5 sm:p-6 ${revoked ? "border-danger" : ""}`}
    >
      <div className="flex items-center gap-3">
        <EntityMark entityId={result.entityId} size={40} />
        <div className="flex min-w-0 flex-col">
          <span className="type-ui font-semibold">{result.entityName}</span>
          <span className="bb-muted type-meta">Issuing entity</span>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <span
          className={`bb-empty__icon m-0 flex-none ${revoked ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}
          aria-hidden
        >
          <Icon className="bb-ico" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="verify-result" className={`bb-section m-0 ${revoked ? "text-danger" : ""}`}>
            {revoked
              ? `This document was revoked${result.revokedAt ? ` on ${formatDate(result.revokedAt)}` : ""}`
              : "This document is genuine"}
          </h2>
          <p className="bb-muted m-0 type-ui">
            {revoked
              ? "It is no longer valid. Ask the person who gave it to you for a current document."
              : `${result.entityName} issued it, and it has not been revoked.`}
          </p>
        </div>
      </div>
      <dl className="m-0">
        <Fact label="Reference">
          <span className="bb-mono">{result.referenceNumber}</span>
        </Fact>
        <Fact label="Document">{result.typeName}</Fact>
        <Fact label="Issued by">{result.entityName}</Fact>
        <Fact label="Issue date">{formatDate(result.issuedAt)}</Fact>
        <Fact label="Holder">
          {result.holderInitials} <span className="bb-muted type-meta">(initials only)</span>
        </Fact>
        <Fact label="Status">
          {revoked ? (
            <StatusTag tone="red" icon={CircleX} onPanel>
              Revoked
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={BadgeCheck} onPanel>
              Valid
            </StatusTag>
          )}
        </Fact>
      </dl>
    </section>
  );
}

function Lookup({ reference }: { reference: string }) {
  const check = useResource(() => api.documents.verify(reference), [reference]);
  if (check.status === "loading") {
    return (
      <LoadingRegion label="Checking the document" className="bb-panel bb-cut flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <Skeleton shape="tile" width={40} />
          <Skeleton width="40%" />
        </div>
        <SkeletonText lines={["70%", "50%", "60%", "45%"]} />
      </LoadingRegion>
    );
  }
  if (check.status === "error") {
    return (
      <EmptyState
        alert
        icon={CircleAlert}
        title="Could not check this document right now"
        headingLevel={2}
        panel
        className="bb-empty--danger"
        action={
          <Button icon={RotateCcw} onClick={check.reload}>
            Retry
          </Button>
        }
      >
        {check.error.message}
      </EmptyState>
    );
  }
  if (!check.data) {
    return (
      <EmptyState icon={SearchX} title="We could not find this document" headingLevel={2} panel>
        No document has the reference <span className="bb-mono">{reference}</span>. Check the number at the bottom of the
        document. It looks like BMS/HR/2026/0142.
      </EmptyState>
    );
  }
  return <Result result={check.data} />;
}

/**
 * HANDOFF page 23: the public page the QR code opens. No sign-in. Shows whether
 * a reference number is genuine, revoked or unknown, with the holder's initials only.
 */
export default function VerifyPage() {
  const router = useRouter();
  const reference = (useSearchParams().get("ref") ?? "").trim();
  const [value, setValue] = useState(reference);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.title = "Verify a document · Big-Matrix Ops";
  }, []);
  useEffect(() => setValue(reference), [reference]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = refError(value);
    setError(problem);
    if (problem) {
      document.getElementById("verify-ref")?.focus();
      return;
    }
    router.replace(routes.verify(value.trim().toUpperCase()));
  };

  return (
    <div className="min-h-dvh bg-bg text-text">
      <main className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-4 pt-10 pb-24 sm:pt-16">
        <header className="flex flex-col gap-2">
          <span className="bb-label inline-flex items-center gap-1.5">
            <BadgeCheck className="bb-ico" aria-hidden />
            Big-Matrix document check
          </span>
          <h1 className="bb-title m-0">Verify a document</h1>
          <p className="bb-muted m-0">
            Scan the QR code on the document, or type the reference number printed at the bottom of it.
          </p>
        </header>

        <form onSubmit={submit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <TextField
            id="verify-ref"
            className="flex-1"
            label="Reference number"
            placeholder="BMS/HR/2026/0142"
            value={value}
            onValueChange={(v) => {
              setValue(v);
              if (error) setError(refError(v));
            }}
            validate={refError}
            error={error}
            autoComplete="off"
            spellCheck={false}
            inputClassName="bb-mono"
          />
          <Button type="submit" variant="solid" icon={Search} className="sm:mt-6">
            Check document
          </Button>
        </form>

        {reference ? <Lookup reference={reference} /> : null}

        <p className="bb-muted m-0 inline-flex items-start gap-1.5 type-meta">
          <Lock className="bb-ico mt-0.5 flex-none" aria-hidden />
          To protect privacy, this page shows the holder&apos;s initials only, never their name or the document&apos;s contents.
        </p>
      </main>
      <MockPanel />
    </div>
  );
}
