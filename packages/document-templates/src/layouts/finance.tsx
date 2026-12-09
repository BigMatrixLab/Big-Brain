import type { ReactNode } from "react";
import { itemsTotal, parseLineItems, vatAmount } from "@big-brain/shared";
import { FieldP, Grid, Items, Label, Legal, Parties, PaymentMode, PersonName, SigBox, SigLine, Subject, TextP, Words, type TotalRow } from "../blocks";
import { Fld, Txt, hasValue, optionOn, tx, useDoc, useEditing } from "../edit";
import type { DocumentLayout } from "./types";

// Finance, procurement and sales documents: centred titles, boxed details, line items, approvals.

function useTotal(id = "items"): number {
  const { data } = useDoc();
  return itemsTotal(parseLineItems(data.fields[id]));
}

function money(fields: Record<string, unknown>, id: string): number {
  const v = fields[id];
  return typeof v === "number" && Number.isSafeInteger(v) ? v : 0;
}

/** "Rafiul Islam, Project Manager": the person the requisition is for, and their position. */
function Requester() {
  return (
    <>
      <PersonName />, <Fld id="position" />
    </>
  );
}

const signatoryName = (name: string | undefined) => name || "Authorised signatory";

export const paymentVoucher: DocumentLayout = {
  kind: "finance",
  subtitle: () => <Txt k="subtitle" d="Debit voucher" />,
  Body: () => {
    const total = useTotal();
    return (
      <>
        <Grid
          rows={[
            { k: "payee", label: "Pay to", value: <Fld id="payee" /> },
            { k: "head", label: "Head of account", value: <Fld id="accountHead" /> },
            { k: "fund", label: "Fund", value: <Fld id="fund" />, field: "fund" },
            { k: "project", label: "Project", value: <Fld id="project" />, field: "project" },
            { k: "against", label: "Against", value: <Fld id="against" />, field: "against" },
          ]}
        />
        <Items totals={(sub) => [{ k: "total", label: "Total", amount: sub, kind: "total" }]} />
        <Words amount={total} />
        <PaymentMode />
        <SigBox
          signers={[
            { k: "prepared", label: "Prepared by", field: "preparedBy", title: "" },
            { k: "checked", label: "Checked by", field: "checkedBy", title: "" },
            { k: "approved", label: "Approved by", field: "approvedBy", title: "" },
            { k: "received", label: "Received by", title: "Payee or representative" },
          ]}
        />
      </>
    );
  },
};

export const moneyReceipt: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data, letterhead } = useDoc();
    return (
      <>
        <p>{tx("p1")`Received with thanks from ${<strong><Fld id="receivedFrom" /></strong>} the amount below.`}</p>
        <Words amount={money(data.fields, "amount")} figure={<Fld id="amount" kind="money" />} big />
        <Grid
          rows={[
            { k: "from", label: "Received from", value: <Fld id="receivedFrom" /> },
            { k: "against", label: "Against", value: <Fld id="against" /> },
            { k: "date", label: "Date received", value: <Fld id="receivedOn" kind="date" /> },
          ]}
        />
        <PaymentMode />
        <TextP k="p2" d="A cheque payment is valid once the cheque is cleared." />
        <SigLine signers={[{ k: "received", label: "Received by", field: "receivedBy", title: `For ${letterhead.legalName}` }]} />
      </>
    );
  },
};

export const purchaseRequisition: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data } = useDoc();
    const position = typeof data.fields.position === "string" ? data.fields.position : "";
    return (
      <>
        <Grid
          rows={[
            { k: "by", label: "Requested by", value: <Requester /> },
            { k: "dept", label: "Department and project", value: <Fld id="department" /> },
            { k: "fund", label: "Budget head and fund", value: <Fld id="fund" />, field: "fund" },
            { k: "need", label: "Required by", value: <Fld id="requiredBy" kind="date" /> },
          ]}
        />
        <Items priceLabel="Estimated unit price" totals={(sub) => [{ k: "total", label: "Estimated total", amount: sub, kind: "total" }]} />
        <Label k="purpose.label" d="Purpose" />
        <FieldP id="purpose" />
        <SigLine
          signers={[
            { k: "requested", label: "Requested by", name: data.personName, title: position },
            { k: "recommended", label: "Recommended by", field: "recommendedBy", title: "" },
            { k: "approved", label: "Approved by", field: "approvedBy", title: "" },
          ]}
        />
      </>
    );
  },
};

export const cashAdvanceRequisition: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data } = useDoc();
    const total = useTotal();
    const position = typeof data.fields.position === "string" ? data.fields.position : "";
    return (
      <>
        <Grid
          rows={[
            { k: "by", label: "Requested by", value: <Requester /> },
            { k: "project", label: "Project", value: <Fld id="project" />, field: "project" },
            { k: "fund", label: "Budget head and fund", value: <Fld id="fund" />, field: "fund" },
            { k: "settle", label: "Settle by", value: <Fld id="settleBy" kind="date" /> },
          ]}
        />
        <Label k="purpose.label" d="Purpose" />
        <FieldP id="purpose" />
        <Items priceLabel="Estimated rate" totals={(sub) => [{ k: "total", label: "Advance requested", amount: sub, kind: "total" }]} />
        <Words amount={total} />
        <TextP k="p2" d="I will settle this advance with receipts by the date above and return any unspent balance." />
        <SigLine
          signers={[
            { k: "requested", label: "Requested by", name: data.personName, title: position },
            { k: "checked", label: "Checked by", field: "checkedBy", title: "" },
            { k: "approved", label: "Approved by", field: "approvedBy", title: "" },
          ]}
        />
      </>
    );
  },
};

export const advanceSettlement: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data } = useDoc();
    const spent = useTotal();
    const taken = money(data.fields, "advanceTaken");
    const balance = taken - spent;
    const position = typeof data.fields.position === "string" ? data.fields.position : "";
    return (
      <>
        <Grid
          rows={[
            { k: "by", label: "Submitted by", value: <Requester /> },
            { k: "ref", label: "Advance reference", value: <span className="bbdoc-mono"><Fld id="advanceRef" /></span> },
            { k: "taken", label: "Advance taken", value: <Fld id="advanceTaken" kind="money" />, num: true },
            { k: "receipts", label: "Receipts attached", value: <Fld id="receipts" kind="number" />, field: "receipts" },
          ]}
        />
        <Items
          priceLabel="Rate"
          totals={(sub): TotalRow[] => [
            { k: "spent", label: "Total spent", amount: sub, kind: "sub" },
            { k: "taken", label: "Advance taken", amount: taken },
            balance >= 0
              ? { k: "returned", label: "Balance returned to the office", amount: balance, kind: "total" }
              : { k: "due", label: "Balance due to the employee", amount: -balance, kind: "total" },
          ]}
        />
        <Words amount={Math.abs(balance)} />
        {balance >= 0 ? (
          <TextP k="p2" d="The balance was returned in cash to the office on the date of this settlement." />
        ) : (
          <TextP k="p2b" d="The balance is paid to the employee with the next payment run." />
        )}
        <SigLine
          signers={[
            { k: "submitted", label: "Submitted by", name: data.personName, title: position },
            { k: "checked", label: "Checked by", field: "checkedBy", title: "" },
            { k: "approved", label: "Approved by", field: "approvedBy", title: "" },
          ]}
        />
      </>
    );
  },
};

function order(services: boolean): DocumentLayout {
  return {
    kind: "finance",
    subtitle: services ? () => <Txt k="subtitle" d="Purchase order for services" /> : undefined,
    Body: () => {
      const { data } = useDoc();
      const total = useTotal();
      return (
        <>
          <Grid
            rows={[
              { k: "vendor", label: "Vendor", value: <Fld id="vendor" /> },
              { k: "contact", label: "Vendor contact", value: <Fld id="vendorContact" />, field: "vendorContact" },
            ]}
          />
          <TextP
            k="p1"
            d={`Please ${services ? "carry out the work" : "supply the items"} below at the prices and on the terms stated. Quote this order number on your invoice and delivery challan.`}
          />
          <Items totals={(sub) => [{ k: "total", label: "Total, VAT and AIT included", amount: sub, kind: "total" }]} />
          <Words amount={total} />
          <Grid
            rows={
              services
                ? [
                    { k: "at", label: "Work at", value: <Fld id="workAt" />, field: "workAt" },
                    { k: "by", label: "Complete by", value: <Fld id="completeBy" kind="date" /> },
                    { k: "pay", label: "Payment", value: <Fld id="paymentTerms" /> },
                    { k: "warranty", label: "Warranty", value: <Fld id="warranty" />, field: "warranty" },
                  ]
                : [
                    { k: "to", label: "Deliver to", value: <Fld id="deliverTo" />, field: "deliverTo" },
                    { k: "by", label: "Deliver by", value: <Fld id="deliverBy" kind="date" /> },
                    { k: "pay", label: "Payment", value: <Fld id="paymentTerms" /> },
                    { k: "warranty", label: "Warranty", value: <Fld id="warranty" />, field: "warranty" },
                  ]
            }
          />
          <SigLine
            signers={[
              { k: "approved", label: "Approved by", field: "approvedBy", name: signatoryName(data.signatory?.name), title: data.signatory?.title ?? "", signature: data.signatory?.signatureUrl },
              { k: "vendor", label: "Accepted by vendor", title: "Name, signature and seal" },
            ]}
          />
        </>
      );
    },
  };
}

export const workOrder = order(true);
export const purchaseOrder = order(false);

/** Subtotal, VAT at the chosen rate (when VAT is on) and the total. */
function useVatTotals(totalLabel: string) {
  const { data } = useDoc();
  const editing = useEditing();
  const vatOn = optionOn(data.fields, "vat");
  const rate = typeof data.fields.vatRate === "number" ? data.fields.vatRate : 15;
  return {
    vatOn,
    rows: (sub: number): TotalRow[] => {
      if (!vatOn) return [{ k: "total", label: totalLabel, amount: sub, kind: "total" }];
      const vat = vatAmount(sub, rate);
      return [
        { k: "sub", label: "Subtotal", amount: sub },
        {
          k: "vat",
          label: `VAT (${rate}%)`,
          labelNode: editing ? (
            <>
              <Txt k="total.vat" d="VAT" /> (<Fld id="vatRate" kind="number" placeholder="15" />
              %)
            </>
          ) : undefined,
          amount: vat,
        },
        { k: "total", label: totalLabel, amount: sub + vat, kind: "total" },
      ];
    },
    grand: (sub: number) => (vatOn ? sub + vatAmount(sub, rate) : sub),
  };
}

function clientColumn({ k, label }: { k: string; label: string }): { k: string; label: string; lines: ReactNode[] } {
  return {
    k,
    label,
    lines: [
      <strong key="n">
        <Fld id="clientName" />
      </strong>,
      <Fld key="a" id="clientAddress" placeholder="Client address" />,
      <OptionalLine key="t" field="attention" prefix={<Txt k="attn" d="Attn: " />} />,
    ],
  };
}

function OptionalLine({ field, prefix }: { field: string; prefix: ReactNode }) {
  const { data } = useDoc();
  const editing = useEditing();
  if (!editing && !hasValue(data.fields, field)) return null;
  return (
    <>
      {prefix}
      <Fld id={field} />
    </>
  );
}

export const quotation: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data, letterhead } = useDoc();
    const vat = useVatTotals("Total");
    return (
      <>
        <Parties
          left={clientColumn({ k: "for", label: "Quotation for" })}
          right={{
            k: "details",
            label: "Details",
            lines: [
              <span key="v">{tx("valid")`Valid until ${<Fld id="validUntil" kind="date" />}`}</span>,
              <OptionalLine key="p" field="preparedBy" prefix={<Txt k="preparedBy" d="Prepared by " />} />,
            ],
          }}
        />
        <Subject />
        <Items priceLabel="Rate" totals={vat.rows} inWords={vat.grand} />
        <Grid
          rows={[
            { k: "terms", label: "Payment terms", value: <Fld id="paymentTerms" />, field: "paymentTerms" },
            {
              k: "prices",
              label: "Prices",
              value: vat.vatOn ? <Txt k="prices.vat" d="In BDT, VAT included in the total as shown" /> : <Txt k="prices.novat" d="In BDT, VAT not included" />,
            },
          ]}
        />
        <SigLine
          signers={[{ k: "for", label: `For ${letterhead.legalName}`, field: "preparedBy", name: signatoryName(data.signatory?.name), title: data.signatory?.title ?? "", signature: data.signatory?.signatureUrl }]}
        />
      </>
    );
  },
};

export const invoice: DocumentLayout = {
  kind: "finance",
  Body: () => {
    const { data, letterhead } = useDoc();
    const vat = useVatTotals("Total due");
    const tbc = (id: string) => (hasValue(data.fields, id) ? <Fld id={id} /> : <Fld id={id} placeholder="To be confirmed" />);
    const editing = useEditing();
    const bankValue = (id: string) => (editing ? tbc(id) : hasValue(data.fields, id) ? <Fld id={id} /> : "To be confirmed");
    return (
      <>
        <Parties
          left={clientColumn({ k: "billTo", label: "Bill to" })}
          right={{
            k: "details",
            label: "Details",
            lines: [
              <OptionalLine key="o" field="clientOrderRef" prefix={<Txt k="order" d="Your order: " />} />,
              <span key="d">{tx("due")`Due date: ${<Fld id="dueDate" kind="date" />}`}</span>,
            ],
          }}
        />
        <Subject />
        <Items priceLabel="Rate" totals={vat.rows} inWords={vat.grand} />
        <div className="bbdoc-bank">
          <b>
            <Txt k="bank.title" d="Bank details" />
          </b>
          <dl>
            <dt>
              <Txt k="bank.name" d="Account name" />
            </dt>
            <dd>{letterhead.legalName}</dd>
            <dt>
              <Txt k="bank.bank" d="Bank and branch" />
            </dt>
            <dd>{bankValue("bankName")}</dd>
            <dt>
              <Txt k="bank.account" d="Account number" />
            </dt>
            <dd className="bbdoc-mono">{bankValue("accountNumber")}</dd>
            <dt>
              <Txt k="bank.routing" d="Routing number" />
            </dt>
            <dd className="bbdoc-mono">{bankValue("routingNumber")}</dd>
          </dl>
          <p>
            {tx("bank.note")`Payment terms: due by ${<Fld id="dueDate" kind="date" />}, by bank transfer or account payee cheque. Quote ${<span className="bbdoc-mono">{data.referenceNumber ?? "the reference number"}</span>} with the payment.`}
          </p>
        </div>
        <SigLine signers={[{ k: "for", label: `For ${letterhead.legalName}`, name: signatoryName(data.signatory?.name), title: data.signatory?.title ?? "", signature: data.signatory?.signatureUrl }]} />
      </>
    );
  },
};

