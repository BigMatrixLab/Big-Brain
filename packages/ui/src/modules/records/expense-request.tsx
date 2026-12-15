import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  Calendar,
  Check,
  CircleAlert,
  CircleX,
  Download,
  Eye,
  FileImage,
  FileText,
  FolderKanban,
  History,
  Paperclip,
  ReceiptText,
  RotateCcw,
  Tag,
  User,
  Wallet,
  X,
} from "lucide-react";
import { formatDate, formatDayKey, formatShortDate, formatTaka } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { CardScroll } from "../../lib/card-scroll";

/** HUD code for FUI ("EXP01"); Standard ignores it. */
const CARD_CODE = { "--bb-code": '"EXP"' } as CSSProperties;
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { EmptyState } from "../../display/empty-state";
import { LoadingRegion, Skeleton, SkeletonText } from "../../display/loader";
import { RoleName } from "../../display/role-badge";
import { StatusTag, type StatusName } from "../../display/status-tag";
import { TextArea } from "../../forms/text-area";
import { amountInWords } from "../../forms/money-words";
import { formatFileSize } from "../../controls/file-drop";
import { firstName, Steps, stepsFor } from "./expense-request-steps";

type DateInput = Date | string | number;

export type ExpenseStatus = "pending" | "approved" | "rejected" | "paid";

export interface ExpensePerson {
  id: string;
  name: string;
  role: { name: string; color: string };
}

export interface ExpenseReceipt {
  name: string;
  sizeBytes: number;
  /** "image/jpeg", "application/pdf". */
  contentType: string;
}

export interface ExpenseRequestData {
  id: string;
  /** Human-facing number, "EXP-0187". */
  reference: string;
  purpose: string;
  amountPoisha: number;
  requester: ExpensePerson;
  /** Day the money was spent. */
  expenseDate?: DateInput;
  submittedAt: DateInput;
  project?: { id: string; name: string };
  /** What the money is for: "Data collection", "Transportation". */
  category?: string;
  /** Budget head, once picked on approval: "Travel (Lab)". */
  budgetHead?: string;
  receipt?: ExpenseReceipt;
  status: ExpenseStatus;
  /** Who approved or rejected, and when. */
  decidedBy?: ExpensePerson;
  decidedAt?: DateInput;
  rejectionReason?: string;
  paidAt?: DateInput;
  /** Who acts at the approval step when it is still open, for example "COO". */
  approverLabel?: string;
}

export type ExpenseBusyAction = "approve" | "reject" | "pay";

export interface ExpenseRequestProps {
  request: ExpenseRequestData;
  /** "detail" shows the stepper, receipt and actions. "card" is the compact list version. */
  variant?: "detail" | "card";
  /** The viewer may approve or reject (Superadmin). Others see no actions. */
  canApprove?: boolean;
  /** The viewer records payments (Superadmin). */
  canMarkPaid?: boolean;
  onApprove?: () => void;
  /** Reject asks for a reason in place before this is called. */
  onReject?: (reason: string) => void;
  onMarkPaid?: () => void;
  /** Pending requests: approve and pay in one step. Shown next to Approve when given. */
  onPayNow?: () => void;
  /** The action in progress: its button shows a spinner and the others wait. */
  busy?: ExpenseBusyAction;
  /** Replaces the built-in actions, for example Approve opening a fund and budget head picker. */
  actions?: ReactNode;
  /** Wraps the foot (View history and the actions), for example to move it into a side sheet's bottom bar. */
  footSlot?: (foot: ReactNode) => ReactNode;
  onViewReceipt?: () => void;
  /** Saves the receipt to the device. Shown next to View receipt when given. */
  onDownloadReceipt?: () => void;
  onViewHistory?: () => void;
  /** Card variant: the request's page. */
  href?: string;
  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  /**
   * Detail variant inside a sheet or dialog that already frames it. FUI drops the card frame and
   * its header (the status moves beside the amount) so it is not a card inside a card. Standard is unchanged.
   */
  bare?: boolean;
  className?: string;
}

const STATUS_TAG: Record<ExpenseStatus, StatusName> = {
  pending: "pending",
  approved: "approved",
  rejected: "rejected",
  paid: "paid",
};

const STATUS_TONE: Record<ExpenseStatus, string> = {
  pending: "var(--attention)",
  approved: "var(--success)",
  rejected: "var(--danger)",
  paid: "var(--success)",
};

function tone(value: string): CSSProperties {
  return { "--tone": value } as CSSProperties;
}

function receiptIcon(contentType: string): LucideIcon {
  return contentType.startsWith("image/") ? FileImage : FileText;
}

/** "৳62,000.00" split so the sign sits small, with the amount in words for screen readers. */
function Amount({ poisha, className }: { poisha: number; className?: string }) {
  const text = formatTaka(poisha, { symbol: false });
  return (
    <span className={cx("bb-amount", className)}>
      <span aria-hidden>
        <small>৳</small>
        {text}
      </span>
      <span className="bb-sr">{amountInWords(poisha)}</span>
    </span>
  );
}

function ShellHead({ request, className }: { request: ExpenseRequestData; className?: string }) {
  return (
    <div className={cx("bb-panel__head flex-wrap", className)}>
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="bb-icon-tile bb-icon-tile--sm" style={tone(STATUS_TONE[request.status])} aria-hidden>
          <ReceiptText className="bb-ico" aria-hidden />
        </span>
        <span className="bb-label min-w-0">
          <span className="bb-mono">{request.reference}</span> · {request.purpose}
        </span>
      </span>
      <StatusTag status={STATUS_TAG[request.status]} onPanel />
    </div>
  );
}

/**
 * One expense request from submit to paid: amount, details, receipt, the steps and the next action for the viewer.
 * Spec: design/components/standard/ExpenseRequest.
 */
export function ExpenseRequest({
  request,
  variant = "detail",
  canApprove = false,
  canMarkPaid = false,
  onApprove,
  onReject,
  onMarkPaid,
  onPayNow,
  busy,
  actions,
  footSlot,
  onViewReceipt,
  onDownloadReceipt,
  onViewHistory,
  href,
  loading = false,
  error,
  onRetry,
  bare = false,
  className,
}: ExpenseRequestProps) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const r = request;
  const sectionLabel = `Expense request ${r.reference}`;

  if (loading) {
    return (
      <section className={cx("bb-panel bb-cut", bare && "bb-expense--bare", className)} style={CARD_CODE} aria-label="Expense request">
        <LoadingRegion label="Loading expense request" className="flex flex-col gap-4 p-4">
          <Skeleton width="55%" />
          <Skeleton width={180} height={30} />
          <SkeletonText lines={["70%", "50%", "60%"]} />
        </LoadingRegion>
      </section>
    );
  }

  if (error) {
    return (
      <section className={cx("bb-panel bb-cut", bare && "bb-expense--bare", className)} style={CARD_CODE} aria-label="Expense request">
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not load this request"
          action={
            onRetry ? (
              <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {error}
        </EmptyState>
      </section>
    );
  }

  const compact = variant === "card";
  const details = (
    <dl className="bb-kv m-0 min-w-0">
      <dt>
        <User className="bb-ico" aria-hidden />
        Requested by
      </dt>
      <dd>
        <RoleName name={r.requester.name} color={r.requester.role.color} />
      </dd>
      {!compact && r.expenseDate !== undefined && (
        <>
          <dt>
            <Calendar className="bb-ico" aria-hidden />
            Spent on
          </dt>
          <dd>{typeof r.expenseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.expenseDate) ? formatDayKey(r.expenseDate) : formatDate(r.expenseDate)}</dd>
        </>
      )}
      {r.project && (
        <>
          <dt>
            <FolderKanban className="bb-ico" aria-hidden />
            Project
          </dt>
          <dd>{r.project.name}</dd>
        </>
      )}
      {r.category && (
        <>
          <dt>
            <Tag className="bb-ico" aria-hidden />
            Category
          </dt>
          <dd>{r.category}</dd>
        </>
      )}
      {!compact && r.budgetHead && (
        <>
          <dt>
            <Wallet className="bb-ico" aria-hidden />
            Budget head
          </dt>
          <dd>{r.budgetHead}</dd>
        </>
      )}
      <dt>
        <Calendar className="bb-ico" aria-hidden />
        Submitted
      </dt>
      <dd>{formatShortDate(r.submittedAt)}</dd>
    </dl>
  );

  if (variant === "card") {
    return (
      <section className={cx("bb-panel bb-cut bb-expensecard relative", className)} style={CARD_CODE} aria-label={sectionLabel}>
        <ShellHead request={r} />
        <div className="bb-panel__body flex flex-wrap items-start justify-between gap-4 max-sm:gap-1.5">
          <Amount poisha={r.amountPoisha} />
          <div className="min-w-0 max-sm:hidden">{details}</div>
          {/* Phones: the details as one short line instead of a list. */}
          <p className="bb-muted m-0 w-full type-meta sm:hidden">
            {[r.requester.name, r.project?.name, r.category, formatShortDate(r.submittedAt)].filter(Boolean).join(" · ")}
          </p>
        </div>
        {href && (
          <a
            href={href}
            className="absolute inset-0 rounded-card hover:bg-text/5 focus-visible:shadow-focus focus-visible:outline-none"
            aria-label={`Open ${r.reference}, ${r.purpose}`}
          />
        )}
      </section>
    );
  }

  const nextAction: "decide" | "pay" | null =
    r.status === "pending" && canApprove ? "decide" : r.status === "approved" && canMarkPaid ? "pay" : null;
  const anyBusy = busy !== undefined;

  const cancelReject = () => {
    setRejecting(false);
    setReason("");
    setReasonError(undefined);
  };

  const submitReject = (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) {
      setReasonError(`Write a reason so ${firstName(r.requester.name)} knows what to fix.`);
      reasonRef.current?.focus();
      return;
    }
    onReject?.(reason.trim());
  };

  let actionArea: ReactNode = null;
  if (actions !== undefined) {
    actionArea = actions;
  } else if (nextAction === "decide" && !rejecting) {
    actionArea = (
      <>
        <Button variant="secondary" icon={X} onClick={() => setRejecting(true)} disabled={anyBusy}>
          Reject...
        </Button>
        {onPayNow && (
          <Button variant="secondary" icon={Banknote} onClick={onPayNow} disabled={anyBusy}>
            Pay now...
          </Button>
        )}
        <Button
          variant="solid"
          icon={Check}
          onClick={onApprove}
          busy={busy === "approve"}
          busyLabel="Approving..."
          disabled={anyBusy && busy !== "approve"}
        >
          Approve
        </Button>
      </>
    );
  } else if (nextAction === "pay") {
    actionArea = (
      <Button variant="solid" icon={Banknote} onClick={onMarkPaid} busy={busy === "pay"} busyLabel="Marking paid...">
        Mark paid
      </Button>
    );
  }

  const ReceiptIcon = r.receipt ? receiptIcon(r.receipt.contentType) : Paperclip;

  return (
    <section className={cx("bb-panel bb-cut", bare && "bb-expense--bare", className)} style={CARD_CODE} aria-label={sectionLabel}>
      <ShellHead request={r} className={bare ? "fui:hidden" : undefined} />
      <CardScroll className="bb-panel__body flex flex-col gap-4">
        {/* FUI: the amount and purpose on top, then the details at full width, so long values are not cut off in a sheet. */}
        <div className="bb-expense__lead flex flex-wrap items-start justify-between gap-4 fui:flex-col fui:flex-nowrap fui:items-stretch fui:gap-3">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <Amount poisha={r.amountPoisha} />
              {bare ? (
                <span className="hidden fui:inline-flex">
                  <StatusTag status={STATUS_TAG[r.status]} />
                </span>
              ) : null}
            </span>
            <span className="hidden type-ui text-text fui:block">{r.purpose}</span>
          </span>
          <div className="min-w-0 fui:w-full fui:border-t fui:border-separator fui:pt-3">{details}</div>
        </div>
        {r.receipt ? (
          <div className="bb-receipt max-w-full self-start fui:self-stretch">
            <span className="bb-icon-tile bb-icon-tile--sm" style={tone("var(--role-researcher)")} aria-hidden>
              <ReceiptIcon className="bb-ico" aria-hidden />
            </span>
            <span className="min-w-0 break-all">
              {r.receipt.name}
              <small>{formatFileSize(r.receipt.sizeBytes)}</small>
            </span>
            {onViewReceipt && <IconButton label="View receipt" icon={Eye} size="sm" onClick={onViewReceipt} />}
            {onDownloadReceipt && <IconButton label={`Download ${r.receipt.name}`} tooltip="Download" icon={Download} size="sm" onClick={onDownloadReceipt} />}
          </div>
        ) : (
          <span className="bb-muted type-meta flex items-center gap-1.5">
            <Paperclip className="bb-ico" aria-hidden />
            No receipt attached
          </span>
        )}
        <Steps steps={stepsFor(r)} />
        {r.status === "rejected" && r.rejectionReason && (
          <p className="m-0 flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2 type-ui">
            <CircleX className="bb-ico mt-0.5 flex-none text-danger" aria-hidden />
            <span>
              <span className="font-semibold">
                Rejected{r.decidedBy ? ` by ${r.decidedBy.name}` : ""}:
              </span>{" "}
              {r.rejectionReason}
            </span>
          </p>
        )}
        {rejecting && nextAction === "decide" && actions === undefined && (
          <form className="flex flex-col gap-3" onSubmit={submitReject} noValidate>
            <TextArea
              ref={reasonRef}
              label="Reason for rejecting"
              hint={`${firstName(r.requester.name)} sees this with the request.`}
              value={reason}
              onValueChange={(v) => {
                setReason(v);
                if (v.trim()) setReasonError(undefined);
              }}
              onBlur={() => {
                if (!reason.trim()) setReasonError(`Write a reason so ${firstName(r.requester.name)} knows what to fix.`);
              }}
              error={reasonError}
              maxRows={5}
              autoFocus
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={cancelReject} disabled={busy === "reject"}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" icon={X} busy={busy === "reject"} busyLabel="Rejecting...">
                Reject request
              </Button>
            </div>
          </form>
        )}
      </CardScroll>
      {(() => {
        if (!(onViewHistory || actionArea) || (rejecting && nextAction === "decide" && actions === undefined)) return null;
        const foot = (
          <div className="bb-panel__foot flex-wrap justify-between">
            {onViewHistory ? (
              <Button variant="ghost" size="sm" icon={History} onClick={onViewHistory}>
                View history
              </Button>
            ) : (
              <span />
            )}
            {actionArea && <span className="flex flex-wrap gap-2">{actionArea}</span>}
          </div>
        );
        return footSlot ? footSlot(foot) : foot;
      })()}
    </section>
  );
}
