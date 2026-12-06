import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { EntityId } from "@big-brain/types";
import { DocProvider, Txt, optionOn, type DocumentEditor } from "./edit";
import { formatDocDate } from "./format";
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

/** "https://app.example/verify/?ref=..." -> "app.example/verify". For the verify line. */
export function verifyHost(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}

// Lucide icon paths (map-pin, phone, mail, globe), drawn inline so the PDF needs no icon font.
const ICONS = {
  pin: (
    <>
      <path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  phone: (
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
  ),
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
};

function ContactIcon({ name, color }: { name: keyof typeof ICONS; color: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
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
          {data.revokedAt ? <small>on {formatDocDate(data.revokedAt)}</small> : null}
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
  /** Turns the page into the edit form: every word and field can be changed in place. */
  editor?: DocumentEditor | null;
  /** Edit mode: told whether the body runs past the bottom of the page. */
  onOverflow?: (overflowing: boolean) => void;
}

/**
 * One A4 page on the entity's letterhead: reference and date, the type's body and signatures, and a
 * verify row with the QR code (and, for the Lab, the NSU seal). Shared by the edit form, the preview
 * and the PDF, so what people edit is what gets issued (decision 0005).
 */
export function DocumentPage({ data, className, style, headingLevel = 1, editor = null, onOverflow }: DocumentPageProps) {
  const Title = `h${headingLevel}` as const;
  const letterhead = LETTERHEADS[data.entityId];
  const layout = DOCUMENT_LAYOUTS[data.typeId];
  const issueDate = formatDocDate(data.issuedAt ?? new Date());
  const host = verifyHost(data.verifyUrl);
  const hasRef = data.referenceNumber !== null;
  const showQr = hasRef && data.verifyUrl !== null;
  const seal = letterhead.partnerSeal && optionOn(data.fields, "nsuSeal") ? letterhead.partnerSeal : null;
  const position = typeof data.fields.position === "string" ? data.fields.position : "";
  const body = useRef<HTMLDivElement>(null);
  const lastOverflow = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el || !onOverflow) return;
    const over = el.scrollHeight > el.clientHeight + 1;
    if (over !== lastOverflow.current) {
      lastOverflow.current = over;
      onOverflow(over);
    }
  });

  const pageStyle = { ...style, "--bbdoc-accent": letterhead.accent, "--bbdoc-band-dark": letterhead.bandDark } as CSSProperties;
  const label = data.personName ? `${data.typeName} for ${data.personName}` : data.typeName;

  return (
    <DocProvider value={{ data, letterhead, editor }}>
      <article
        className={["bbdoc-page", `bbdoc-kind-${layout.kind}`, editor ? "bbdoc-page--editing" : "", className].filter(Boolean).join(" ")}
        style={pageStyle}
        aria-label={label}
        data-status={data.status}
      >
        <DocumentStyles />
        <header className="bbdoc-head">
          <img className="bbdoc-logo" src={letterhead.logo.src} alt={letterhead.logo.alt} />
          <ul className="bbdoc-contact" aria-label="Contact details">
            <li>
              <span>
                {letterhead.addressLines[0]}
                <br />
                {letterhead.addressLines[1]}
              </span>
              <ContactIcon name="pin" color={letterhead.accent} />
            </li>
            <li>
              <span>{letterhead.phone}</span>
              <ContactIcon name="phone" color={letterhead.accent} />
            </li>
            <li>
              <span>{letterhead.email}</span>
              <ContactIcon name="mail" color={letterhead.accent} />
            </li>
            <li>
              <span>{letterhead.web}</span>
              <ContactIcon name="globe" color={letterhead.accent} />
            </li>
          </ul>
        </header>
        <div className="bbdoc-rule" aria-hidden />

        <div className="bbdoc-content">
          <div className="bbdoc-refline">
            <span>
              <span className="bbdoc-lbl">Ref:</span>
              <span className="bbdoc-mono">{data.referenceNumber ?? "Assigned when issued"}</span>
            </span>
            <span>
              <span className="bbdoc-lbl">Date:</span>
              {issueDate}
            </span>
          </div>
          {layout.to ? (
            <div className="bbdoc-to">
              <span className="bbdoc-lbl">
                <Txt k="to.label" d="To" />
              </span>
              <br />
              <strong>
                <Txt k="person" d={data.personName} label="Name" />
              </strong>
              {position || editor ? (
                <>
                  <br />
                  <Txt k="to.position" d={position} label="Position line" />
                </>
              ) : null}
            </div>
          ) : null}
          <div className="bbdoc-body" ref={body}>
            <Title className="bbdoc-title">
              <Txt k="title" d={data.typeName} label="Title" />
            </Title>
            {layout.subtitle ? <p className="bbdoc-subtitle">{layout.subtitle()}</p> : null}
            <layout.Body />
          </div>
          <div className="bbdoc-verify">
            {showQr ? (
              <a href={data.verifyUrl as string} data-pdf-link={data.verifyUrl as string} tabIndex={editor ? -1 : undefined}>
                <QrCode className="bbdoc-qr" value={data.verifyUrl as string} size="17mm" label={`QR code to verify ${data.referenceNumber}`} />
              </a>
            ) : (
              <span className="bbdoc-qr-empty">QR code added when issued</span>
            )}
            <div className="bbdoc-verify-text">
              <b>Reference </b>
              <span className="bbdoc-mono">{data.referenceNumber ?? "assigned when issued"}</span>
              {hasRef ? ` · Issued ${issueDate}` : null}
              <br />
              {data.status === "revoked" ? (
                <span className="bbdoc-revoked-note">
                  This document was revoked{data.revokedAt ? ` on ${formatDocDate(data.revokedAt)}` : ""} and is no longer valid.
                </span>
              ) : (
                <>To check this document is genuine, scan the code{host ? ` or go to ${host} and enter the reference number` : ""}.</>
              )}
            </div>
            {seal ? <img className="bbdoc-seal" src={seal.src} alt={seal.alt} /> : null}
          </div>
        </div>

        <footer className="bbdoc-foot">
          <span>{letterhead.footerName}</span>
          <span>
            Page <b>1</b> of <b>1</b>
          </span>
        </footer>
        <div className="bbdoc-band" aria-hidden>
          <span />
          <span />
        </div>
        <Watermark data={data} />
      </article>
    </DocProvider>
  );
}
