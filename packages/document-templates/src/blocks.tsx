import type { CSSProperties, ReactNode } from "react";
import { formatTaka, itemsTotal, lineAmount, parseLineItems, serializeLineItems, takaInWords, type DocumentLineItem } from "@big-brain/shared";
import { ChoiceBoxes, EditableText, Fld, Txt, hasValue, useDoc } from "./edit";
import { firstName } from "./format";
import { PAPER } from "./paper";

// The pieces documents are made of. Each prints plain text, and turns into its edit form in edit mode.

/** The person's full name. Editing it (to add "Mr", say) changes every place it appears. */
export function PersonName({ strong }: { strong?: boolean }) {
  const { data } = useDoc();
  const name = <Txt k="person" d={data.personName} label="Name" />;
  return strong ? <strong>{name}</strong> : name;
}

/** "Misbah" in "Dear Misbah,". */
export function FirstName() {
  const { data } = useDoc();
  return <Txt k="firstName" d={firstName(data.personName)} label="First name" />;
}

/** The entity's name in running text: "Big-Matrix Solutions Ltd.". */
export function Legal() {
  const { letterhead } = useDoc();
  return <span className="bbdoc-nb">{letterhead.legalName}</span>;
}

export function P({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={className}>{children}</p>;
}

/** A paragraph that is only template text. Empty when the issuer clears it. */
export function TextP({ k, d, className }: { k: string; d: string; className?: string }) {
  const { data, editor } = useDoc();
  const own = data.fields[`t:${k}`];
  if (!editor && own === "") return null;
  return (
    <p className={className}>
      <Txt k={k} d={d} multiline />
    </p>
  );
}

export interface Row {
  /** Key for the label's wording. */
  k: string;
  label: string;
  value: ReactNode;
  /** Field the row shows; rows of empty optional fields are left out of the printed page. */
  field?: string;
  num?: boolean;
}

function useRows(rows: Row[]) {
  const { data, editor } = useDoc();
  return rows
    .map((r) => ({ ...r, empty: r.field ? !hasValue(data.fields, r.field) : false }))
    .filter((r) => editor || !r.empty);
}

/** Label and value rows with thin rules: the terms of a letter. */
export function Terms({ rows }: { rows: Row[] }) {
  const shown = useRows(rows);
  if (shown.length === 0) return null;
  return (
    <table className="bbdoc-terms">
      <tbody>
        {shown.map((r) => (
          <tr key={r.k} className={r.empty ? "bbdoc-ed-faded" : undefined}>
            <th scope="row">
              <Txt k={`row.${r.k}`} d={r.label} />
            </th>
            <td className={r.num ? "bbdoc-num" : undefined}>{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Boxed label and value cells, two to a row: vouchers and orders. */
export function Grid({ rows }: { rows: Row[] }) {
  const shown = useRows(rows);
  if (shown.length === 0) return null;
  const pairs: Row[][] = [];
  for (let i = 0; i < shown.length; i += 2) pairs.push(shown.slice(i, i + 2));
  return (
    <table className="bbdoc-grid">
      <tbody>
        {pairs.map((pair) => (
          <tr key={pair[0]!.k}>
            {pair.map((r) => (
              <GridCell key={r.k} row={r} span={pair.length === 1} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GridCell({ row, span }: { row: Row & { empty?: boolean }; span: boolean }) {
  return (
    <>
      <th scope="row" className={row.empty ? "bbdoc-ed-faded" : undefined}>
        <Txt k={`row.${row.k}`} d={row.label} />
      </th>
      <td colSpan={span ? 3 : undefined} className={[row.num ? "bbdoc-num" : "", row.empty ? "bbdoc-ed-faded" : ""].filter(Boolean).join(" ") || undefined}>
        {row.value}
      </td>
    </>
  );
}

export interface TotalRow {
  k: string;
  label: string;
  /** Replaces the editable label, for labels with a field in them ("VAT (15%)"). */
  labelNode?: ReactNode;
  amount: number;
  kind?: "sub" | "total";
}

/** Rows of items with SL, description, quantity, unit, price and amount, and the totals under them. */
export function Items({
  id = "items",
  priceLabel = "Unit price",
  totals,
  inWords,
}: {
  id?: string;
  priceLabel?: string;
  totals: (subtotal: number) => TotalRow[];
  /** Adds "Amount in words" under the totals for this amount. */
  inWords?: (subtotal: number) => number;
}) {
  const { data, editor } = useDoc();
  const items = parseLineItems(data.fields[id]);
  const subtotal = itemsTotal(items);
  const invalid = editor?.errors?.[id];
  const set = (next: DocumentLineItem[]) => editor?.setField(id, next.length ? serializeLineItems(next) : undefined);
  const update = (i: number, patch: Partial<DocumentLineItem>) => set(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const rows = editor && items.length === 0 ? [] : items;
  const words = inWords?.(subtotal);
  return (
    <>
      <table className="bbdoc-items" aria-invalid={invalid ? true : undefined} title={invalid} style={invalid ? ({ outline: `0.4mm solid ${PAPER.error}` } as CSSProperties) : undefined}>
        <thead>
          <tr>
            <th scope="col" className="bbdoc-sl">
              <Txt k="items.sl" d="SL" />
            </th>
            <th scope="col">
              <Txt k="items.description" d="Description" />
            </th>
            <th scope="col" className="bbdoc-r">
              <Txt k="items.qty" d="Qty" />
            </th>
            <th scope="col">
              <Txt k="items.unit" d="Unit" />
            </th>
            <th scope="col" className="bbdoc-r">
              <Txt k="items.price" d={priceLabel} />
            </th>
            <th scope="col" className="bbdoc-r">
              <Txt k="items.amount" d="Amount" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((it, i) => (
            <tr key={i} className="bbdoc-ed-row">
              <td className="bbdoc-sl">{i + 1}</td>
              <td>
                {editor ? (
                  <EditableText value={it.description} label={`Item ${i + 1} description`} placeholder="Describe the item" field onChange={(t) => update(i, { description: t })} />
                ) : (
                  it.description
                )}
              </td>
              <td className="bbdoc-r bbdoc-num">
                {editor ? (
                  <EditableText
                    value={it.quantity.toLocaleString("en-IN")}
                    editValue={String(it.quantity)}
                    label={`Item ${i + 1} quantity`}
                    field
                    onCommit={(t) => {
                      const n = Number(t.replace(/,/g, "").trim());
                      if (Number.isFinite(n) && n >= 0) update(i, { quantity: Math.round(n * 100) / 100 });
                    }}
                  />
                ) : (
                  it.quantity.toLocaleString("en-IN")
                )}
              </td>
              <td>{editor ? <EditableText value={it.unit} label={`Item ${i + 1} unit`} placeholder="pcs" field onChange={(t) => update(i, { unit: t.slice(0, 20) })} /> : it.unit}</td>
              <td className="bbdoc-r bbdoc-num">
                {editor ? (
                  <EditableText
                    value={formatTaka(it.unitPrice)}
                    editValue={formatTaka(it.unitPrice, { symbol: false }).replace(/\.00$/, "")}
                    label={`Item ${i + 1} price in taka`}
                    field
                    onCommit={(t) => {
                      const cleaned = t.replace(/[৳,\s]/g, "");
                      const poisha = /^\d+(\.\d{1,2})?$/.test(cleaned) ? Math.round(Number(cleaned) * 100) : null;
                      if (poisha !== null && Number.isSafeInteger(poisha)) update(i, { unitPrice: poisha });
                    }}
                  />
                ) : (
                  formatTaka(it.unitPrice)
                )}
              </td>
              <td className="bbdoc-r bbdoc-num">
                {formatTaka(lineAmount(it))}
                {editor ? (
                  <button
                    type="button"
                    className="bbdoc-ed-btn bbdoc-ed-remove"
                    aria-label={`Remove item ${i + 1}`}
                    title={`Remove item ${i + 1}`}
                    onClick={() => set(items.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {totals(subtotal).map((t) => (
            <tr key={t.k} className={t.kind ? `bbdoc-${t.kind}` : undefined}>
              <th scope="row" colSpan={5}>
                {t.labelNode ?? <Txt k={`total.${t.k}`} d={t.label} />}
              </th>
              <td className="bbdoc-r bbdoc-num">{formatTaka(t.amount)}</td>
            </tr>
          ))}
          {words !== undefined ? (
            <tr className="bbdoc-inwords">
              <td colSpan={6}>
                <b>
                  <Txt k="words.label" d="Amount in words:" />
                </b>
                {takaInWords(words)}
              </td>
            </tr>
          ) : null}
        </tfoot>
      </table>
      {editor ? (
        <div className="bbdoc-ed-add">
          <button type="button" className="bbdoc-ed-btn" onClick={() => set([...items, { description: "", unit: "pcs", quantity: 1, unitPrice: 0 }])}>
            + Add item
          </button>
        </div>
      ) : null}
    </>
  );
}

/** "Amount: ৳... Amount in words: Taka ... only". */
export function Words({ amount, figure, big }: { amount: number; figure?: ReactNode; big?: boolean }) {
  return (
    <div className={`bbdoc-words${big ? " bbdoc-words--big" : ""}`}>
      <span>
        <b>
          <Txt k="words.amount" d="Amount:" />
        </b>
        <span className="bbdoc-num bbdoc-fig">{figure ?? formatTaka(amount)}</span>
      </span>
      <span>
        <b>
          <Txt k="words.label" d="Amount in words:" />
        </b>
        {takaInWords(Math.abs(amount))}
      </span>
    </div>
  );
}

/** Payment mode tick boxes and the cheque or transfer reference. */
export function PaymentMode({ id = "paymentMode", refField = "paymentRef" }: { id?: string; refField?: string }) {
  const { editor } = useDoc();
  const options = editor?.fieldDefs.find((d) => d.id === id)?.options ?? ["Cash", "Cheque", "Bank transfer"];
  return (
    <div className="bbdoc-mode">
      <b>
        <Txt k="mode.label" d="Payment mode:" />
      </b>
      <ChoiceBoxes id={id} options={options} />
      <span className="bbdoc-mono">
        <Fld id={refField} placeholder="Cheque or transfer reference" />
      </span>
    </div>
  );
}

/** Two side-by-side blocks: who it is for and the details. */
export function Parties({ left, right }: { left: { k: string; label: string; lines: ReactNode[] }; right: { k: string; label: string; lines: ReactNode[] } }) {
  return (
    <div className="bbdoc-parties">
      {[left, right].map((col) => (
        <div key={col.k}>
          <b>
            <Txt k={`party.${col.k}`} d={col.label} />
          </b>
          {col.lines.map((line, i) => (line ? <span key={i} className="bbdoc-line">{line}</span> : null))}
        </div>
      ))}
    </div>
  );
}

/** The empty space above a signer's name. Holds the signatory's signature image when there is one. */
function SignSpace({ url }: { url?: string | null }) {
  return (
    <div className="bbdoc-sign-space" aria-hidden>
      {url ? <img className="bbdoc-signature" src={url} alt="" /> : null}
    </div>
  );
}

/** "Sincerely," and the signatory, for letters and certificates. */
export function LetterSign({ closing = "Sincerely,", short }: { closing?: string; short?: boolean }) {
  const { data, letterhead } = useDoc();
  const name = data.signatory?.name || "Authorised signatory";
  const meta = `${data.signatory?.title ? `${data.signatory.title}, ` : ""}${letterhead.legalName}`;
  return (
    <div className={`bbdoc-sign${short ? " bbdoc-sign--short" : ""}`}>
      <p>
        <Txt k="sign.closing" d={closing} />
      </p>
      {short ? null : <SignSpace url={data.signatory?.signatureUrl} />}
      {short ? null : (
        <>
          <p className="bbdoc-sign-name">
            <Txt k="sign.name" d={name} label="Signatory name" />
          </p>
          <p className="bbdoc-sign-meta">
            <Txt k="sign.meta" d={meta} label="Signatory title" />
          </p>
        </>
      )}
    </div>
  );
}

export interface Signer {
  k: string;
  /** "Prepared by". Null for no label (certificates). */
  label: string | null;
  /** Name from a field, editable on the page. */
  field?: string;
  /** Or a fixed default name (the entity's signatory), editable as text. */
  name?: string;
  title: string;
  dated?: boolean;
  /** Resolved signature image (same-origin or data URL), drawn above the name. */
  signature?: string | null;
}

function SignerName({ s }: { s: Signer }) {
  const { data, editor } = useDoc();
  if (s.field && (editor || hasValue(data.fields, s.field) || s.name === undefined)) {
    return <Fld id={s.field} placeholder={s.name || "Name, or leave blank to sign by hand"} />;
  }
  if (s.name !== undefined) return <Txt k={`signer.${s.k}.name`} d={s.name} label={`${s.label ?? "Signer"} name`} />;
  return editor ? <Txt k={`signer.${s.k}.name`} d="" label={`${s.label ?? "Signer"} name`} /> : null;
}

/** Signature lines side by side: requisitions, letters signed as received. */
export function SigLine({ signers }: { signers: Signer[] }) {
  return (
    <div className="bbdoc-sigline" style={{ "--bbdoc-cols": Math.max(signers.length, 2) } as CSSProperties}>
      {signers.map((s) => (
        <div key={s.k}>
          {s.label ? (
            <p className="bbdoc-lbl">
              <Txt k={`signer.${s.k}.label`} d={s.label} />
            </p>
          ) : null}
          <SignSpace url={s.signature} />
          <p className="bbdoc-sign-name">
            <SignerName s={s} />
            {" "}
          </p>
          <p className="bbdoc-sign-meta">
            <Txt k={`signer.${s.k}.title`} d={s.title} />
          </p>
          {s.dated ? (
            <p className="bbdoc-sign-meta">
              <Txt k={`signer.${s.k}.date`} d="Date:" />
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Boxed approvals under vouchers: Prepared by, Checked by, Approved by, Received by. */
export function SigBox({ signers }: { signers: Signer[] }) {
  return (
    <table className="bbdoc-sigbox">
      <tbody>
        <tr>
          {signers.map((s) => (
            <td key={s.k}>
              <span className="bbdoc-lbl">
                <Txt k={`signer.${s.k}.label`} d={s.label ?? ""} />
              </span>
              <span className="bbdoc-nm">
                <SignerName s={s} />
              </span>
              <span className="bbdoc-tt">
                <Txt k={`signer.${s.k}.title`} d={s.title} />
              </span>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** "Subject: ..." line. */
export function Subject({ field = "subject" }: { field?: string }) {
  return (
    <p className="bbdoc-subject">
      <span className="bbdoc-lbl">
        <Txt k="subject.label" d="Subject:" />
      </span>
      <Fld id={field} />
    </p>
  );
}

/** A paragraph holding one long text field. Left out of the printed page when empty. */
export function FieldP({ id, className = "bbdoc-pre" }: { id: string; className?: string }) {
  const { data, editor } = useDoc();
  if (!editor && !hasValue(data.fields, id)) return null;
  return (
    <p className={className}>
      <Fld id={id} kind="longtext" />
    </p>
  );
}

/** "Label" on its own line above a paragraph (Purpose). */
export function Label({ k, d }: { k: string; d: string }) {
  return (
    <p className="bbdoc-label">
      <Txt k={k} d={d} />
    </p>
  );
}
