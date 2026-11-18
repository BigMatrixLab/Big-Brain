import type { CSSProperties } from "react";
import type { EntityId } from "@big-brain/types";
import { formatLetterDate } from "./format";
import { labLetterhead } from "./lab/letterhead";
import { DOCUMENT_LAYOUTS } from "./layouts";
import type { DocumentRenderData, Letterhead } from "./letterhead-types";
import { QrCode } from "./qr-code";
import { solutionsLetterhead } from "./solutions/letterhead";
import { DOCUMENT_CSS } from "./styles";

export const LETTERHEADS: Record<EntityId, Letterhead> = {
  solutions: solutionsLetterhead,
  lab: labLetterhead,
};

/** The document's styles, hoisted into <head> once however many pages render (React 19). */
export function DocumentStyles() {
  return (
    <style href="bb-document-templates" precedence="default">
      {DOCUMENT_CSS}
    </style>
  );
}

/** "https://app.example/verify/?ref=..." -> "app.example/verify". For the footer line. */
export function verifyHost(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}

function Watermark({ data }: { data: DocumentRenderData }) {
  if (data.status === "draft") {
    return (
      <div className="bbdoc-watermark" aria-hidden>
        <span>
          <strong>Draft</strong>
        </span>
      </div>
    );
  }
  if (data.status === "revoked") {
    return (
      <div className="bbdoc-watermark bbdoc-watermark--revoked" aria-hidden>
        <span>
          <strong>Revoked</strong>
          {data.revokedAt ? <small>on {formatLetterDate(data.revokedAt)}</small> : null}
        </span>
      </div>
    );
  }
  return null;
}

export interface DocumentPageProps {
  data: DocumentRenderData;
  className?: string;
  style?: CSSProperties;
  /** Level of the document title. 1 on the print view, 2 inside an app page that has its own h1. */
  headingLevel?: 1 | 2 | 3;
}

/**
 * One A4 page: the entity's letterhead, reference and date, the type's body,
 * the signature block and a footer with the reference number, issue date and
 * a QR code that opens the verify page. Shared by the preview and print view,
 * so what people preview is what gets issued (decision 0005).
 */
export function DocumentPage({ data, className, style, headingLevel = 1 }: DocumentPageProps) {
  const Title = `h${headingLevel}` as const;
  const letterhead = LETTERHEADS[data.entityId];
  const layout = DOCUMENT_LAYOUTS[data.typeId];
  const issueDate = formatLetterDate(data.issuedAt ?? new Date());
  const subtitle = layout.subtitle?.({ data, letterhead }) ?? null;
  const host = verifyHost(data.verifyUrl);
  const hasRef = data.referenceNumber !== null;
  const showQr = hasRef && data.verifyUrl !== null;

  return (
    <article
      className={["bbdoc-page", className].filter(Boolean).join(" ")}
      style={style}
      aria-label={`${data.typeName} for ${data.personName}`}
      data-status={data.status}
    >
      <DocumentStyles />
      <header className="bbdoc-head">
        <div className="bbdoc-brand">
          <span className={`bbdoc-mark bbdoc-mark--${letterhead.markStyle}`} aria-hidden>
            {letterhead.monogram}
          </span>
          <div>
            <p className="bbdoc-name">{letterhead.legalName}</p>
            <p className="bbdoc-tagline">{letterhead.tagline}</p>
          </div>
        </div>
        <div className="bbdoc-contact">
          {letterhead.addressLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
          <div>{letterhead.contactLine}</div>
        </div>
      </header>

      <div className="bbdoc-meta">
        <span>
          <span className="bbdoc-meta-label">Ref.</span>
          <span className="bbdoc-mono">{data.referenceNumber ?? "Not issued"}</span>
        </span>
        <span>
          <span className="bbdoc-meta-label">Date</span>
          {issueDate}
        </span>
      </div>

      <Title className="bbdoc-title">{data.typeName}</Title>
      {subtitle ? <p className="bbdoc-subtitle">{subtitle}</p> : null}

      <div className="bbdoc-body">
        <layout.Body data={data} letterhead={letterhead} />

        {layout.signed && (
          <div className="bbdoc-sign">
            <p>Sincerely,</p>
            <div className="bbdoc-sign-line" aria-hidden />
            <p className="bbdoc-sign-name">{data.signatory?.name ?? "Authorised signatory"}</p>
            <p className="bbdoc-sign-meta">
              {data.signatory?.title ? `${data.signatory.title}, ` : ""}
              {letterhead.legalName}
            </p>
          </div>
        )}
      </div>

      <footer className="bbdoc-foot">
        {showQr ? (
          <QrCode
            className="bbdoc-qr"
            value={data.verifyUrl as string}
            label={`QR code to verify ${data.referenceNumber}`}
          />
        ) : (
          <span className="bbdoc-qr-empty">QR code added when issued</span>
        )}
        <div className="bbdoc-foot-text">
          <div>
            <span className="bbdoc-foot-strong">Reference </span>
            <span className="bbdoc-mono bbdoc-foot-strong">{data.referenceNumber ?? "Assigned when issued"}</span>
            {hasRef ? ` · Issued ${issueDate}` : null}
          </div>
          {data.status === "revoked" ? (
            <div className="bbdoc-revoked-note">
              This document was revoked{data.revokedAt ? ` on ${formatLetterDate(data.revokedAt)}` : ""} and is no longer valid.
            </div>
          ) : (
            <div>
              To check this document is genuine, scan the code{host ? ` or go to ${host} and enter the reference number` : ""}.
            </div>
          )}
          <div>
            {letterhead.legalName} · {letterhead.addressLines.join(", ")}
          </div>
        </div>
      </footer>

      <Watermark data={data} />
    </article>
  );
}
