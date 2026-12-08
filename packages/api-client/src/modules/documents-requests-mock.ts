import { REQUESTABLE_DOCUMENT_TYPES, type DocumentRequest, type DocumentRequestInput, type DocumentTypeId } from "@big-brain/types";
import { ApiError } from "../errors";
import { personRef } from "../mock/fixtures";
import { conflict, invalid, mockList, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";

/*
 * Document requests for the mock API: the same rules as the server (apps/api/src/modules/documents/request-routes.ts).
 * Issuing one goes through the mock `issue` with `requestId`, which calls answerMockRequest.
 */

interface RequestRow {
  id: string;
  typeId: DocumentTypeId;
  userId: string;
  purpose: string;
  note: string | null;
  status: DocumentRequest["status"];
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  declineReason: string | null;
  documentId: string | null;
}

const ago = (days: number, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3_600_000).toISOString();

function seeds(): RequestRow[] {
  return [
    {
      id: "drq_noc_nadia",
      typeId: "noc",
      userId: "usr_nadia",
      purpose: "Conference travel to Singapore, 12 to 16 January",
      note: "Addressed to the Visa Section, High Commission of Singapore.",
      status: "pending",
      requestedAt: ago(0, 5),
      decidedAt: null,
      decidedBy: null,
      declineReason: null,
      documentId: null,
    },
    {
      id: "drq_emp_imran",
      typeId: "employment-certificate",
      userId: "usr_imran",
      purpose: "Opening a bank account, BRAC Bank",
      note: null,
      status: "pending",
      requestedAt: ago(1, 2),
      decidedAt: null,
      decidedBy: null,
      declineReason: null,
      documentId: null,
    },
    {
      id: "drq_sal_misbah",
      typeId: "salary-certificate",
      userId: "usr_misbah",
      purpose: "Home loan application, City Bank",
      note: null,
      status: "issued",
      requestedAt: "2026-11-08T09:15:00Z",
      decidedAt: "2026-11-09T06:20:00Z",
      decidedBy: "usr_farhan",
      declineReason: null,
      documentId: "doc_s04",
    },
    {
      id: "drq_rec_misbah",
      typeId: "recommendation-letter",
      userId: "usr_misbah",
      purpose: "Master's application, University of Dhaka",
      note: null,
      status: "declined",
      requestedAt: "2026-10-20T08:00:00Z",
      decidedAt: "2026-10-21T05:30:00Z",
      decidedBy: "usr_tanvir",
      declineReason: "Ask your lead for this one first, then send it again with the programme name.",
      documentId: null,
    },
  ];
}

let rows: RequestRow[] = seeds();

export function resetMockDocumentRequests(): void {
  rows = seeds();
}

interface Deps {
  typeName: (id: DocumentTypeId) => string;
  referenceOf: (documentId: string) => string | null;
}

function toRequest(r: RequestRow, deps: Deps): DocumentRequest {
  return {
    id: r.id,
    typeId: r.typeId,
    typeName: deps.typeName(r.typeId),
    person: personRef(r.userId),
    purpose: r.purpose,
    note: r.note,
    status: r.status,
    requestedAt: r.requestedAt,
    decidedAt: r.decidedAt,
    decidedBy: r.decidedBy && r.status !== "withdrawn" ? personRef(r.decidedBy) : null,
    declineReason: r.declineReason,
    documentId: r.documentId,
    referenceNumber: r.documentId ? deps.referenceOf(r.documentId) : null,
  };
}

function pending(id: string): RequestRow {
  const row = rows.find((r) => r.id === id) ?? notFound("That request");
  if (row.status !== "pending") conflict(`This request was already ${row.status}. Reload to see the latest.`);
  return row;
}

const ISSUERS_ONLY = "Only Admins and Superadmins can decide document requests.";

/**
 * The mock issue answers a request: the same checks as the server. Returns the step that marks it issued, to run
 * once the document is saved.
 */
export function answerMockRequest(requestId: string, draft: { typeId: DocumentTypeId; personId: string | null }): (documentId: string) => void {
  const row = pending(requestId);
  const me = viewer();
  if (row.userId === me.id) throw new ApiError("forbidden", "You cannot issue a document you asked for yourself. Another Admin or Superadmin has to.", 403);
  if (row.typeId !== draft.typeId || row.userId !== draft.personId) invalid("This document does not match the request. Keep the document type and the person they asked for.");
  return (documentId) => Object.assign(row, { status: "issued", documentId, decidedBy: me.id, decidedAt: nowIso() });
}

export function mockRequestMethods(deps: Deps) {
  const out = (r: RequestRow) => toRequest(r, deps);
  return {
    myRequests: () =>
      mockList(
        () => {
          const me = viewer();
          return rows
            .filter((r) => r.userId === me.id)
            .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
            .map(out);
        },
        () => [] as DocumentRequest[],
      ),

    requestDocument: (input: DocumentRequestInput) =>
      mockWrite(() => {
        const me = viewer();
        if (!(REQUESTABLE_DOCUMENT_TYPES as readonly string[]).includes(input.typeId)) invalid("Pick a document from the list.", { fields: { typeId: "invalid" } });
        const purpose = input.purpose.trim();
        if (purpose.length < 3) invalid("Say what it is for, such as Home loan application, City Bank.", { fields: { purpose: "Too short" } });
        const name = deps.typeName(input.typeId).toLowerCase();
        const aName = `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
        if (rows.some((r) => r.userId === me.id && r.typeId === input.typeId && r.status === "pending")) conflict(`You already asked for ${aName}. Wait for it, or withdraw that request first.`);
        const row: RequestRow = {
          id: newId("drq"),
          typeId: input.typeId,
          userId: me.id,
          purpose,
          note: input.note?.trim() || null,
          status: "pending",
          requestedAt: nowIso(),
          decidedAt: null,
          decidedBy: null,
          declineReason: null,
          documentId: null,
        };
        rows.push(row);
        return out(row);
      }),

    withdrawRequest: (id: string) =>
      mockWrite(() => {
        const row = pending(id);
        if (row.userId !== viewer().id) throw new ApiError("forbidden", "Only the person who asked can withdraw a request.", 403);
        Object.assign(row, { status: "withdrawn", decidedAt: nowIso() });
        return out(row);
      }),

    requests: (query: { status?: "pending" } = {}) =>
      mockList(
        () => {
          requireLevel("admin", ISSUERS_ONLY);
          return query.status === "pending"
            ? rows.filter((r) => r.status === "pending").sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)).map(out)
            : [...rows].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map(out);
        },
        () => {
          requireLevel("admin", ISSUERS_ONLY);
          return [] as DocumentRequest[];
        },
      ),

    declineRequest: (id: string, reason: string) =>
      mockWrite(() => {
        requireLevel("admin", ISSUERS_ONLY);
        const row = pending(id);
        const me = viewer();
        if (row.userId === me.id) throw new ApiError("forbidden", "You cannot decline your own request. Withdraw it instead.", 403);
        const why = reason.trim();
        if (why.length < 5) invalid("Say why, so they know what to do next.", { fields: { reason: "Too short" } });
        Object.assign(row, { status: "declined", decidedBy: me.id, decidedAt: nowIso(), declineReason: why });
        return out(row);
      }),
  };
}
