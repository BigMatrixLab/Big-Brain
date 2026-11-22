"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { dhakaToUtc, logWeekDays, logWeekFor, shiftLogWeek } from "@big-brain/shared";
import { mockPeople } from "@big-brain/api-client";
import {
  Button,
  DocumentList,
  ExpenseRequest,
  FundSummary,
  LogEntry,
  WeekRail,
  type BudgetHead,
  type DocumentItem,
  type ExpenseBusyAction,
  type ExpenseRequestData,
  type LogLine,
  type LogSaveState,
} from "@big-brain/ui";
import { Specimen, States } from "../specimen";

// Specimens for packages/ui/src/modules/records: Log Book, Finance and Document Hub pieces.
// Invented sample data. "Now" is fixed to Wed 18 Nov 2026, 10:41 Dhaka so every state is stable.

const NOW = dhakaToUtc(2026, 11, 18, 10, 41);
const THIS_WEEK = logWeekFor(NOW);
const LAST_WEEK = shiftLogWeek(THIS_WEEK, -1);
const TWO_WEEKS_AGO = shiftLogWeek(THIS_WEEK, -2);

function fixture(id: string) {
  const p = mockPeople.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown fixture person ${id}`);
  return { id: p.id, name: p.name, role: { name: p.role.name, color: p.role.color } };
}

const ayesha = fixture("usr_ayesha");
const nadia = fixture("usr_nadia");
const monir = fixture("usr_monir");
const tanvir = fixture("usr_tanvir");

/* ------------------------------------------------------------------
   WeekRail
   ------------------------------------------------------------------ */

function WeekRailSpecimen() {
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = shiftLogWeek(THIS_WEEK, offset);
  const days = logWeekDays(shown);
  const logged = offset === 0 ? days.slice(0, 2) : offset === -1 ? days : days.slice(0, 1);

  return (
    <Specimen name="WeekRail" note="design/components/standard/WeekRail">
      <div className="flex max-w-xl flex-col gap-2">
        <span className="bb-label">This week, days are buttons; previous and next week (next stops at this week)</span>
        <WeekRail
          week={shown.id}
          now={NOW}
          loggedDays={logged}
          submitted={offset === -1}
          onSelectDay={setPicked}
          onPreviousWeek={() => setOffset((o) => o - 1)}
          onNextWeek={() => setOffset((o) => Math.min(0, o + 1))}
        />
        <span className="bb-muted text-[13px]" aria-live="polite">
          {picked ? `Jumped to lines for ${picked}` : "Choose a day to jump to its lines."}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="bb-label">Last week, submitted</span>
          <WeekRail week={LAST_WEEK.id} now={NOW} loggedDays={logWeekDays(LAST_WEEK)} submitted />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Two weeks ago, missed (red, with the word)</span>
          <WeekRail week={TWO_WEEKS_AGO.id} now={NOW} loggedDays={logWeekDays(TWO_WEEKS_AGO).slice(0, 1)} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Thursday is today</span>
          <WeekRail week={THIS_WEEK.id} now={dhakaToUtc(2026, 11, 19, 15, 0)} loggedDays={logWeekDays(THIS_WEEK).slice(0, 4)} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Loading</span>
          <WeekRail week={THIS_WEEK.id} now={NOW} loading />
        </div>
      </div>
    </Specimen>
  );
}

/* ------------------------------------------------------------------
   LogEntry
   ------------------------------------------------------------------ */

const DRAFT_LINES: LogLine[] = [
  { id: "l1", text: "Finished 2FA sign-in with authenticator and email fallback." },
  { id: "l2", text: "Reviewed Ayesha's CT label batch 07." },
  { id: "l3", text: "Drafted the Standard theme for Big-Matrix Ops." },
];

const NADIA_LINES: LogLine[] = [
  { id: "n1", text: "Collected 120 soil samples from the Sylhet tea garden plots." },
  { id: "n2", text: "Cleaned and labelled sample batch 3 for the spectrometer." },
  { id: "n3", text: "Wrote the field trip expense request with receipts." },
];

let nextLine = 100;
const newLineId = () => `line_${nextLine++}`;

/** Simulates the page: debounced auto-save, then Submit. */
function useLogDraft(initial: LogLine[]) {
  const [lines, setLines] = useState(initial);
  const [saveState, setSaveState] = useState<LogSaveState | undefined>(initial.length ? "saved" : undefined);
  const [savedAt, setSavedAt] = useState<Date>(NOW);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (next: LogLine[]) => {
    setLines(next);
    setSaveState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setSaveState("saved");
      setSavedAt(new Date());
    }, 700);
  };
  return { lines, setLines, change, saveState, savedAt };
}

function LogEntrySpecimen() {
  const draft = useLogDraft(DRAFT_LINES);
  const empty = useLogDraft([]);
  const [status, setStatus] = useState<"draft" | "submitted">("draft");
  const [submittedAt, setSubmittedAt] = useState<Date | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [failing, setFailing] = useState(false);

  const submit = () => {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setStatus("submitted");
      setSubmittedAt(new Date());
    }, 900);
  };

  return (
    <Specimen name="LogEntry" note="design/components/standard/LogEntry">
      <p className="bb-muted m-0 text-[13px]">
        Try it: Enter adds a line (splitting at the caret), Backspace on an empty line removes it, Backspace at the start joins
        with the line above, arrow keys move between lines. Edits auto-save.
      </p>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="bb-label">Own log, this week: draft, then Submit (no question asked)</span>
          <LogEntry
            week={THIS_WEEK.id}
            now={NOW}
            lines={draft.lines}
            status={status}
            onLinesChange={draft.change}
            saveState={draft.saveState}
            savedAt={draft.savedAt}
            onSubmit={submit}
            submitting={submitting}
            submittedAt={submittedAt}
            onViewHistory={() => undefined}
            onImportFromCards={() =>
              draft.change([...draft.lines, { id: newLineId(), text: "Moved kanban drag and drop to Done." }])
            }
            createLineId={newLineId}
          />
          {status === "submitted" && (
            <Button
              size="sm"
              variant="ghost"
              className="self-start"
              onClick={() => {
                setStatus("draft");
                setSubmittedAt(undefined);
              }}
            >
              Reset to draft
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Empty week</span>
          <LogEntry
            week={THIS_WEEK.id}
            now={NOW}
            lines={empty.lines}
            status="draft"
            onLinesChange={empty.change}
            saveState={empty.lines.length ? empty.saveState : undefined}
            savedAt={empty.savedAt}
            onSubmit={() => undefined}
            onImportFromCards={() =>
              empty.change([
                { id: newLineId(), text: "Built kanban drag and drop with keyboard support." },
                { id: newLineId(), text: "Fixed 2FA code paste on Android." },
              ])
            }
            createLineId={newLineId}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Save failed, with Retry</span>
          <LogEntry
            week={THIS_WEEK.id}
            now={NOW}
            lines={DRAFT_LINES.slice(0, 2)}
            status="draft"
            onLinesChange={() => undefined}
            saveState={failing ? "saving" : "error"}
            onRetrySave={() => {
              setFailing(true);
              setTimeout(() => setFailing(false), 900);
            }}
            onSubmit={() => undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Past week not logged yet: will be marked Late</span>
          <LogEntry week={TWO_WEEKS_AGO.id} now={NOW} lines={[]} status="missing" onLinesChange={() => undefined} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Read-only for an Admin: submitted late, edited, with history</span>
          <LogEntry
            week={LAST_WEEK.id}
            now={NOW}
            lines={NADIA_LINES}
            status="late"
            editable={false}
            author={nadia}
            submittedAt={dhakaToUtc(2026, 11, 14, 9, 12)}
            editCount={2}
            onViewHistory={() => undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Read-only, missing week</span>
          <LogEntry week={TWO_WEEKS_AGO.id} now={NOW} lines={[]} status="missing" editable={false} author={ayesha} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Loading</span>
          <LogEntry week={THIS_WEEK.id} lines={[]} status="draft" loading />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Error</span>
          <LogEntry
            week={THIS_WEEK.id}
            lines={[]}
            status="draft"
            error="The server did not answer. Your draft is safe on this device."
            onRetry={() => undefined}
          />
        </div>
      </div>
    </Specimen>
  );
}

/* ------------------------------------------------------------------
   FundSummary
   ------------------------------------------------------------------ */

const LAB_HEADS: BudgetHead[] = [
  { id: "h1", name: "Equipment", allocatedPoisha: 50_000_000, spentPoisha: 32_000_000, href: "#fundsummary" },
  { id: "h2", name: "Salary", allocatedPoisha: 32_000_000, spentPoisha: 29_100_000, href: "#fundsummary" },
  { id: "h3", name: "Travel", allocatedPoisha: 5_000_000, spentPoisha: 5_200_000, href: "#fundsummary" },
];

function FundSummarySpecimen() {
  const [loading, setLoading] = useState(false);
  return (
    <Specimen name="FundSummary" note="design/components/standard/FundSummary">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="bb-label">Grant with a near-limit and an over-budget head, October closed</span>
          <FundSummary
            name="R&D Lab fund 2026"
            entity="lab"
            kind="Grant"
            totalPoisha={120_000_000}
            spentPoisha={66_300_000}
            heads={LAB_HEADS}
            closedThrough="2026-10"
            onViewAll={() => undefined}
            loading={loading}
          />
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1200);
            }}
          >
            Reload fund
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Fund spent past its total, poisha shown, heads open their transactions</span>
          <FundSummary
            name="Client payment, Delta Clinic"
            entity="solutions"
            kind="Client payment"
            totalPoisha={25_000_000}
            spentPoisha={26_245_050}
            heads={[
              { id: "s1", name: "Software licences", allocatedPoisha: 15_000_000, spentPoisha: 14_995_050 },
              { id: "s2", name: "Staff honorarium", allocatedPoisha: 10_000_000, spentPoisha: 11_250_000 },
            ]}
            onOpenHead={() => undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">New fund, no budget heads yet (Superadmin)</span>
          <FundSummary
            name="Seed investment"
            kind="Investment"
            totalPoisha={500_000_000}
            spentPoisha={0}
            heads={[]}
            emptyAction={<Button icon={Plus}>Add budget head</Button>}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Error</span>
          <FundSummary
            name="R&D Lab fund 2026"
            entity="lab"
            totalPoisha={0}
            spentPoisha={0}
            heads={[]}
            error="Finance did not load. Check your connection and try again."
            onRetry={() => undefined}
          />
        </div>
      </div>
    </Specimen>
  );
}

/* ------------------------------------------------------------------
   ExpenseRequest
   ------------------------------------------------------------------ */

const FIELD_TRIP: ExpenseRequestData = {
  id: "exp_187",
  reference: "EXP-0187",
  purpose: "Field trip to Sylhet",
  amountPoisha: 6_200_000,
  requester: nadia,
  expenseDate: dhakaToUtc(2026, 11, 10, 12),
  submittedAt: dhakaToUtc(2026, 11, 12, 15, 20),
  project: { id: "prj_soil", name: "Soil health survey" },
  budgetHead: "Travel (Lab)",
  receipt: { name: "hotel-and-bus.jpg", sizeBytes: 1_887_437, contentType: "image/jpeg" },
  status: "pending",
  approverLabel: "COO",
};

function ExpenseRequestSpecimen() {
  const [request, setRequest] = useState<ExpenseRequestData>(FIELD_TRIP);
  const [busy, setBusy] = useState<ExpenseBusyAction | undefined>();

  const act = (action: ExpenseBusyAction, next: Partial<ExpenseRequestData>) => {
    setBusy(action);
    setTimeout(() => {
      setBusy(undefined);
      setRequest((r) => ({ ...r, ...next }));
    }, 900);
  };

  return (
    <Specimen name="ExpenseRequest" note="design/components/standard/ExpenseRequest">
      <div className="flex max-w-2xl flex-col gap-2">
        <span className="bb-label">
          Superadmin view: Approve, Reject (asks for a reason in place), then Mark paid. Each shows a busy state.
        </span>
        <ExpenseRequest
          request={request}
          canApprove
          canMarkPaid
          busy={busy}
          onApprove={() => act("approve", { status: "approved", decidedBy: tanvir, decidedAt: new Date() })}
          onReject={(reason) =>
            act("reject", { status: "rejected", decidedBy: tanvir, decidedAt: new Date(), rejectionReason: reason })
          }
          onMarkPaid={() => act("pay", { status: "paid", paidAt: new Date() })}
          onViewReceipt={() => undefined}
          onViewHistory={() => undefined}
        />
        {request.status !== "pending" && (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setRequest(FIELD_TRIP)}>
            Reset to pending
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="bb-label">Requester view: status only, no actions</span>
          <ExpenseRequest request={FIELD_TRIP} onViewReceipt={() => undefined} onViewHistory={() => undefined} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Rejected with the reason</span>
          <ExpenseRequest
            request={{
              ...FIELD_TRIP,
              id: "exp_190",
              reference: "EXP-0190",
              purpose: "Lab coats and gloves",
              amountPoisha: 845_050,
              requester: ayesha,
              budgetHead: undefined,
              receipt: undefined,
              status: "rejected",
              decidedBy: monir,
              decidedAt: dhakaToUtc(2026, 11, 16, 11, 5),
              rejectionReason: "No receipt attached. Upload the shop receipt and submit again.",
            }}
            onViewHistory={() => undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Paid</span>
          <ExpenseRequest
            request={{
              ...FIELD_TRIP,
              id: "exp_171",
              reference: "EXP-0171",
              purpose: "Conference registration, Dhaka",
              amountPoisha: 1_500_000,
              receipt: { name: "registration-invoice.pdf", sizeBytes: 348_160, contentType: "application/pdf" },
              status: "paid",
              decidedBy: tanvir,
              decidedAt: dhakaToUtc(2026, 11, 3, 10),
              paidAt: dhakaToUtc(2026, 11, 5, 14),
            }}
            onViewReceipt={() => undefined}
            onViewHistory={() => undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Cards in a list (link to the request)</span>
          <ExpenseRequest variant="card" request={FIELD_TRIP} href="#expenserequest" />
          <ExpenseRequest
            variant="card"
            href="#expenserequest"
            request={{ ...FIELD_TRIP, id: "exp_171", reference: "EXP-0171", purpose: "Conference registration", amountPoisha: 1_500_000, status: "approved" }}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">Loading and error</span>
          <ExpenseRequest request={FIELD_TRIP} loading />
          <ExpenseRequest
            request={FIELD_TRIP}
            error="This request could not be loaded. It may have been withdrawn."
            onRetry={() => undefined}
          />
        </div>
      </div>
    </Specimen>
  );
}

/* ------------------------------------------------------------------
   DocumentList
   ------------------------------------------------------------------ */

const DOCUMENTS: DocumentItem[] = [
  {
    id: "doc_41",
    title: "Experience letter, Nadia Karim",
    kind: "experience-certificate",
    referenceNumber: "BMS/HR/2026/041",
    entity: "solutions",
    issuedAt: dhakaToUtc(2026, 11, 12, 11),
    status: "issued",
    href: "#documentlist",
  },
  {
    id: "doc_310",
    title: "Payslip, October 2026",
    kind: "payslip",
    referenceNumber: "BML/FIN/2026/310",
    entity: "lab",
    issuedAt: dhakaToUtc(2026, 11, 1, 9),
    status: "issued",
    href: "#documentlist",
  },
  {
    id: "doc_18",
    title: "NOC for conference travel",
    kind: "noc",
    referenceNumber: "BML/HR/2026/018",
    entity: "lab",
    status: "draft",
    href: "#documentlist",
  },
  {
    id: "doc_up1",
    title: "Signed NDA, Delta Clinic project",
    kind: "upload",
    entity: "solutions",
    issuedAt: dhakaToUtc(2026, 9, 21, 16),
    status: "issued",
    href: "#documentlist",
  },
];

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title", label: "Title A to Z" },
];

function sortDocs(docs: DocumentItem[], sort: string): DocumentItem[] {
  const time = (d: DocumentItem) => (d.issuedAt ? new Date(d.issuedAt).getTime() : Number.MAX_SAFE_INTEGER);
  const copy = [...docs];
  if (sort === "title") return copy.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "oldest") return copy.sort((a, b) => time(a) - time(b));
  return copy.sort((a, b) => time(b) - time(a));
}

function DocumentListSpecimen() {
  const [sort, setSort] = useState("newest");
  const [downloading, setDownloading] = useState<string | undefined>();
  const [last, setLast] = useState("Nothing yet.");

  const download = (doc: DocumentItem) => {
    setDownloading(doc.id);
    setTimeout(() => {
      setDownloading(undefined);
      setLast(`Downloaded ${doc.title}.`);
    }, 1000);
  };

  return (
    <Specimen name="DocumentList" note="design/components/standard/DocumentList">
      <div className="flex max-w-2xl flex-col gap-2">
        <span className="bb-label">Admin view: Issue document, sort, Download (busy while the PDF renders), View, Share, More</span>
        <DocumentList
          documents={sortDocs(DOCUMENTS, sort)}
          sort={sort}
          sortOptions={SORTS}
          onSortChange={setSort}
          headAction={
            <Button size="sm" icon={Plus}>
              Issue document
            </Button>
          }
          onDownload={download}
          downloadingId={downloading}
          onView={(doc) => setLast(`Opened ${doc.title}.`)}
          onShare={(doc) => setLast(`Share ${doc.title}.`)}
          onMore={(doc) => setLast(`More for ${doc.title}.`)}
        />
        <span className="bb-muted text-[13px]" aria-live="polite">
          {last}
        </span>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <States label="Member view: My documents, no Issue">
          <DocumentList
            title="My documents"
            documents={DOCUMENTS.slice(0, 2)}
            onDownload={() => undefined}
            onMore={() => undefined}
          />
        </States>
        <States label="Empty">
          <DocumentList title="My documents" documents={[]} />
        </States>
        <States label="Loading">
          <DocumentList documents={[]} loading />
        </States>
        <States label="Error">
          <DocumentList
            documents={[]}
            error="Documents did not load. Check your connection and try again."
            onRetry={() => undefined}
          />
        </States>
      </div>
    </Specimen>
  );
}

export default function ModulesRecordsSection() {
  return (
    <>
      <WeekRailSpecimen />
      <LogEntrySpecimen />
      <FundSummarySpecimen />
      <ExpenseRequestSpecimen />
      <DocumentListSpecimen />
    </>
  );
}
