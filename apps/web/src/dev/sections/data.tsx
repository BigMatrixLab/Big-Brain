"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Banknote,
  BookOpen,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Download,
  Ellipsis,
  Pencil,
  ReceiptText,
  RotateCcw,
  Users,
  type LucideIcon,
} from "lucide-react";
import { dhakaToUtc, formatShortDate, formatTaka } from "@big-brain/shared";
import { Button, Matrix, Table, TimeRail, type MatrixPerson, type MatrixWeek, type TableColumn, type TimeRailEvent } from "@big-brain/ui";
import { Specimen, States } from "../specimen";
import { StatsSection } from "./data-stats";

// Specimens for packages/ui/src/data. Each component in every state from its README.
export default function DataSection() {
  return (
    <>
      <StatsSection />
      <TableMatrixTimeRailSpecimens />
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Table, Matrix and TimeRail specimens                                     */
/* ------------------------------------------------------------------------ */

type RequestStatus = "pending" | "approved" | "paid" | "rejected";

interface ExpenseRow {
  id: string;
  person: string;
  initials: string;
  role: string;
  head: string;
  amountPoisha: number;
  submittedAt: Date;
  status: RequestStatus;
}

const STATUS: Record<RequestStatus, { word: string; tag: string; icon: LucideIcon }> = {
  pending: { word: "Pending", tag: "bb-tag--amber", icon: CircleDashed },
  approved: { word: "Approved", tag: "bb-tag--signal", icon: CircleCheck },
  paid: { word: "Paid", tag: "bb-tag--done", icon: Banknote },
  rejected: { word: "Rejected", tag: "bb-tag--red", icon: CircleAlert },
};

const EXPENSES: ExpenseRow[] = [
  {
    id: "exp-1",
    person: "Nadia Karim",
    initials: "NK",
    role: "var(--role-research-assistant)",
    head: "Travel",
    amountPoisha: 6_200_000,
    submittedAt: dhakaToUtc(2026, 11, 16, 10, 20),
    status: "pending",
  },
  {
    id: "exp-2",
    person: "Farhan Mahmud",
    initials: "FM",
    role: "var(--role-software-developer)",
    head: "Equipment",
    amountPoisha: 4_850_000,
    submittedAt: dhakaToUtc(2026, 11, 9, 15, 5),
    status: "paid",
  },
  {
    id: "exp-3",
    person: "Ayesha Rahman",
    initials: "AR",
    role: "var(--role-researcher)",
    head: "Other",
    amountPoisha: 320_000,
    submittedAt: dhakaToUtc(2026, 11, 12, 11, 40),
    status: "rejected",
  },
  {
    id: "exp-4",
    person: "Misbah Khan",
    initials: "MK",
    role: "var(--role-software-developer)",
    head: "Travel",
    amountPoisha: 1_275_050,
    submittedAt: dhakaToUtc(2026, 11, 17, 9, 15),
    status: "approved",
  },
];

function Person({ name, initials, role }: { name: string; initials: string; role: string }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span className="bb-avatar bb-avatar--sm" style={{ "--role": role } as CSSProperties} aria-hidden>
        {initials}
      </span>
      {name}
    </span>
  );
}

function StatusTag({ status }: { status: RequestStatus }) {
  const meta = STATUS[status];
  const Icon = meta.icon;
  return (
    <span className={`bb-tag ${meta.tag}`}>
      <Icon className="bb-ico" aria-hidden />
      {meta.word}
    </span>
  );
}

function ErrorNote({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div
      className="bb-alert min-w-0"
      role="alert"
      style={{ "--tone": "var(--danger)", "--tone-dim": "var(--danger-soft)" } as CSSProperties}
    >
      <CircleAlert className="bb-ico" aria-hidden />
      <div className="bb-alert__body">
        <div className="bb-alert__title">{title}</div>
        <div className="bb-alert__text">The connection dropped. Your data is safe; try again.</div>
        <div className="bb-alert__actions mt-2">
          <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry}>
            Retry
          </Button>
        </div>
      </div>
    </div>
  );
}

function EmptyNote({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="bb-empty min-w-0">
      <span className="bb-empty__icon">
        <Icon className="bb-ico" aria-hidden />
      </span>
      <h4 className="bb-empty__title m-0">{title}</h4>
      <span className="bb-empty__text">{text}</span>
      {action && <div className="bb-empty__actions">{action}</div>}
    </div>
  );
}

const expenseColumns: TableColumn<ExpenseRow>[] = [
  {
    id: "person",
    header: "Requested by",
    cell: (row) => <Person name={row.person} initials={row.initials} role={row.role} />,
    sortValue: (row) => row.person,
  },
  { id: "head", header: "Budget head", cell: (row) => row.head },
  {
    id: "submitted",
    header: "Submitted",
    cell: (row) => <span className="whitespace-nowrap">{formatShortDate(row.submittedAt)}</span>,
    sortValue: (row) => row.submittedAt,
  },
  { id: "amount", header: "Amount", numeric: true, cell: (row) => formatTaka(row.amountPoisha), sortValue: (row) => row.amountPoisha },
  { id: "status", header: "Status", cell: (row) => <StatusTag status={row.status} /> },
];

function rowActions(row: ExpenseRow) {
  return (
    <>
      <Button variant="ghost" size="sm" icon={Pencil} className="bb-btn--icon" aria-label={`Edit ${row.person}'s request`} title="Edit" />
      <Button
        variant="ghost"
        size="sm"
        icon={Ellipsis}
        className="bb-btn--icon"
        aria-label={`More actions for ${row.person}'s request`}
        title="More"
        aria-haspopup="menu"
      />
    </>
  );
}

const WEEKS: MatrixWeek[] = [
  { id: "2026-10-11", label: "W42", start: dhakaToUtc(2026, 10, 11) },
  { id: "2026-10-18", label: "W43", start: dhakaToUtc(2026, 10, 18) },
  { id: "2026-10-25", label: "W44", start: dhakaToUtc(2026, 10, 25) },
  { id: "2026-11-01", label: "W45", start: dhakaToUtc(2026, 11, 1) },
  { id: "2026-11-08", label: "W46", start: dhakaToUtc(2026, 11, 8) },
  { id: "2026-11-15", label: "W47", start: dhakaToUtc(2026, 11, 15) },
];

function weeksOf(...states: MatrixPerson["weeks"][string][]): MatrixPerson["weeks"] {
  return Object.fromEntries(WEEKS.map((w, i) => [w.id, states[i] ?? "future"]));
}

const PEOPLE: MatrixPerson[] = [
  {
    id: "ayesha",
    name: "Ayesha Rahman",
    roleColor: "var(--role-researcher)",
    weeks: weeksOf("submitted", "submitted", "submitted", "submitted", "submitted", "open"),
  },
  {
    id: "nadia",
    name: "Nadia Karim",
    roleColor: "var(--role-research-assistant)",
    weeks: weeksOf("submitted", "missing", "submitted", "late", "submitted", "open"),
  },
  {
    id: "farhan",
    name: "Farhan Mahmud",
    roleColor: "var(--role-software-developer)",
    weeks: weeksOf("submitted", "submitted", "late", "submitted", "missing", "open"),
  },
  {
    id: "misbah",
    name: "Misbah Khan",
    roleColor: "var(--role-software-developer)",
    weeks: weeksOf("exempt", "exempt", "submitted", "submitted", "late", "open"),
  },
];

const at = (hour: number, minute = 0) => dhakaToUtc(2026, 11, 19, hour, minute);

const MEETINGS: TimeRailEvent[] = [
  { id: "standup", title: "Standup", start: at(9, 45), end: at(10, 40), kind: "in-person", icon: Users, place: "Lab room 2" },
  { id: "review", title: "Board review", start: at(12), end: at(13, 30), kind: "online", place: "Google Meet" },
  { id: "sync", title: "Lab sync", start: at(14), end: at(15), kind: "in-person", place: "Lab room 1" },
];

function TableMatrixTimeRailSpecimens() {
  const [opened, setOpened] = useState("Nothing opened yet.");
  const [retries, setRetries] = useState(0);
  const manyRows = Array.from({ length: 12 }, (_, i) => {
    const base = EXPENSES[i % EXPENSES.length] as ExpenseRow;
    return { ...base, id: `many-${i}`, amountPoisha: base.amountPoisha + i * 125_000 };
  });

  return (
    <>
      <Specimen name="Table" note="design/components/standard/Table">
        <States label="Sort, select, row actions and bulk bar">
          <div className="flex w-full min-w-0 flex-col gap-2">
            <Table
              caption="Expense requests"
              columns={expenseColumns}
              rows={EXPENSES}
              getRowId={(row) => row.id}
              getRowLabel={(row) => row.person}
              selectable
              defaultSelectedIds={["exp-1"]}
              defaultSort={{ columnId: "amount", direction: "descending" }}
              bulkActions={(selected, clear) => (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={CircleCheck}
                    onClick={() => {
                      setOpened(`Approved ${selected.length} request${selected.length === 1 ? "" : "s"}.`);
                      clear();
                    }}
                  >
                    Approve
                  </Button>
                  <Button variant="ghost" size="sm" icon={Download}>
                    Export
                  </Button>
                </>
              )}
              rowActions={rowActions}
              onRowClick={(row) => setOpened(`Opened ${row.person}'s ${row.head.toLowerCase()} request.`)}
            />
            <p className="bb-muted text-[13px]" aria-live="polite">
              {opened}
            </p>
          </div>
        </States>
        <States label="Loading">
          <Table
            caption="Expense requests, loading"
            columns={expenseColumns}
            rows={[]}
            getRowId={(row) => row.id}
            selectable
            status="loading"
            loadingRows={3}
            className="w-full"
          />
        </States>
        <States label="Empty">
          <Table
            caption="Expense requests, none yet"
            columns={expenseColumns}
            rows={[]}
            getRowId={(row) => row.id}
            className="w-full"
            empty={
              <EmptyNote
                icon={ReceiptText}
                title="No expense requests yet"
                text="Requests you submit appear here with their status."
                action={<Button variant="secondary">New request</Button>}
              />
            }
          />
        </States>
        <States label="Error">
          <Table
            caption="Expense requests, failed to load"
            columns={expenseColumns}
            rows={[]}
            getRowId={(row) => row.id}
            status="error"
            className="w-full"
            error={
              <ErrorNote
                title={`Could not load expense requests${retries ? ` (tried ${retries + 1} times)` : ""}`}
                onRetry={() => setRetries((n) => n + 1)}
              />
            }
          />
        </States>
        <States label="Compact, sticky header, clickable rows">
          <Table
            caption="Expense requests, all"
            columns={expenseColumns}
            rows={manyRows}
            getRowId={(row) => row.id}
            compact
            maxHeight="260px"
            className="w-full"
            onRowClick={(row) => setOpened(`Opened ${row.person}'s request for ${formatTaka(row.amountPoisha)}.`)}
          />
        </States>
      </Specimen>

      <Specimen name="Matrix" note="design/components/standard/Matrix">
        <States label="Log Book, last 6 weeks (Tab in, then arrow keys; Enter opens)">
          <div className="flex w-full min-w-0 flex-col gap-2">
            <Matrix
              label="Log Book, Lab, last 6 weeks"
              weeks={WEEKS}
              people={PEOPLE}
              onCellActivate={(person, week, state) =>
                setOpened(`Opened ${person.name}'s log for week of ${formatShortDate(week.start)} (${state}).`)
              }
            />
            <p className="bb-muted text-[13px]" aria-live="polite">
              {opened}
            </p>
          </div>
        </States>
        <States label="Loading">
          <Matrix label="Log Book, loading" weeks={WEEKS} people={[]} status="loading" legend={false} />
        </States>
        <States label="Empty and error">
          <div className="grid w-full gap-4 sm:grid-cols-2">
            <Matrix
              label="Log Book, nobody to show"
              weeks={WEEKS}
              people={[]}
              empty={
                <EmptyNote icon={BookOpen} title="Nobody to show" text="No one in this entity keeps a Log Book yet. The CEO is exempt." />
              }
            />
            <Matrix
              label="Log Book, failed"
              weeks={WEEKS}
              people={[]}
              status="error"
              error={<ErrorNote title="Could not load the Log Book grid" onRetry={() => setRetries((n) => n + 1)} />}
            />
          </div>
        </States>
      </Specimen>

      <Specimen name="TimeRail" note="design/components/standard/TimeRail">
        <States label="Today, now at 11:45 AM (hover or Tab to an event)">
          <TimeRail
            className="w-full"
            label="Meetings"
            events={MEETINGS}
            now={at(11, 45)}
            onEventSelect={(event) => setOpened(`Opened ${event.title}.`)}
          />
        </States>
        <States label="Empty day">
          <TimeRail className="w-full" label="Meetings" events={[]} now={at(11, 45)} />
        </States>
      </Specimen>
    </>
  );
}
