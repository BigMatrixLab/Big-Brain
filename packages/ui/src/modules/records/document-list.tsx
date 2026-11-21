import { useId, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Banknote,
  CircleAlert,
  Download,
  Ellipsis,
  Eye,
  FileText,
  Paperclip,
  ReceiptText,
  RotateCcw,
  ScrollText,
  Share2,
} from "lucide-react";
import { formatDate } from "@big-brain/shared";
import { cardCodeStyle } from "../../lib/card-code";
import { CardScroll } from "../../lib/card-scroll";
import { cx } from "../../lib/cx";
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { EmptyState } from "../../display/empty-state";
import { LoadingRegion, SkeletonItem } from "../../display/loader";
import { StatusTag } from "../../display/status-tag";
import type { RecordsEntity } from "./fund-summary";

type DateInput = Date | string | number;

/** Document types at launch (feature plan, Document Hub), plus uploaded files. */
export type DocumentKind =
  | "payslip"
  | "offer-letter"
  | "appointment-letter"
  | "payment-voucher"
  | "invoice"
  | "quotation"
  | "experience-certificate"
  | "salary-certificate"
  | "employment-certificate"
  | "release-letter"
  | "noc"
  | "notice"
  | "upload";

export interface DocumentItem {
  id: string;
  title: string;
  kind: DocumentKind;
  /** "BMS/HR/2026/041". Drafts may not have one yet. */
  referenceNumber?: string;
  entity: RecordsEntity;
  issuedAt?: DateInput;
  status: "issued" | "draft";
  /** The document's page. Rows link to it. */
  href?: string;
}

export interface DocumentSortOption {
  value: string;
  label: string;
}

export interface DocumentListProps {
  documents: DocumentItem[];
  /** List title. Default "Documents". */
  title?: string;
  /** Count shown in the head when the list is paged or filtered. Defaults to the number of rows. */
  total?: number;
  sort?: string;
  sortOptions?: DocumentSortOption[];
  onSortChange?: (value: string) => void;
  /** Right of the head, for example "Issue document" for Admins and Superadmins. Leave out for Members. */
  headAction?: ReactNode;
  /** Download is one click. Issued documents only. */
  onDownload?: (doc: DocumentItem) => void;
  /** Row id whose download is being prepared. */
  downloadingId?: string;
  onView?: (doc: DocumentItem) => void;
  onShare?: (doc: DocumentItem) => void;
  /** Opens the More menu (Share, Revoke, History) anchored to the button. In narrow lists View and Share move into it, so its menu should offer them too. */
  onMore?: (doc: DocumentItem, anchor: HTMLButtonElement) => void;
  /** Opens a row that has no `href`. */
  onOpen?: (doc: DocumentItem) => void;
  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  /** Empty state title, text and action. Defaults suit "My documents". */
  emptyTitle?: ReactNode;
  emptyText?: ReactNode;
  emptyAction?: ReactNode;
  className?: string;
}

interface KindLook {
  icon: LucideIcon;
  tone: string;
}

const LETTER: KindLook = { icon: FileText, tone: "var(--accent)" };
const CERTIFICATE: KindLook = { icon: BadgeCheck, tone: "var(--role-researcher)" };
const MONEY: KindLook = { icon: ReceiptText, tone: "var(--attention)" };

/** Each document type has its own icon and tint so lists scan quickly. */
export const DOCUMENT_KIND_LOOK: Record<DocumentKind, KindLook> = {
  payslip: { icon: Banknote, tone: "var(--success)" },
  "offer-letter": LETTER,
  "appointment-letter": LETTER,
  "release-letter": LETTER,
  noc: LETTER,
  "experience-certificate": CERTIFICATE,
  "salary-certificate": CERTIFICATE,
  "employment-certificate": CERTIFICATE,
  "payment-voucher": MONEY,
  invoice: MONEY,
  quotation: MONEY,
  notice: { icon: ScrollText, tone: "var(--text-muted)" },
  upload: { icon: Paperclip, tone: "var(--text-muted)" },
};

const ENTITY_NAME: Record<RecordsEntity, string> = { solutions: "Solutions", lab: "Lab" };

/**
 * "BMS/HR/2026/041 · Solutions · Thu 12 Nov 2026" as one line. The reference sits in its own span
 * so Standard can lift it into a mono capsule column; the text reads the same either way.
 */
function RefLine({ doc }: { doc: DocumentItem }) {
  const rest = [
    ENTITY_NAME[doc.entity],
    doc.status === "issued" && doc.issuedAt !== undefined ? formatDate(doc.issuedAt) : "Not issued",
  ].join(" · ");
  return (
    <span className="bb-doc__ref truncate">
      <span className={cx("bb-doc__refno", !doc.referenceNumber && "is-none")}>{doc.referenceNumber ?? "No reference yet"}</span>
      <span className="bb-doc__sep"> · </span>
      <span className="bb-doc__refrest">{rest}</span>
    </span>
  );
}

// The title link stretches over the row, so the whole row opens the document; actions sit above it.
const STRETCH =
  "text-inherit no-underline after:absolute after:inset-0 after:rounded-control after:content-[''] focus-visible:outline-none focus-visible:after:shadow-focus";

function ListShell({
  title,
  count,
  sortControl,
  headAction,
  className,
  children,
}: {
  title: string;
  count?: number;
  sortControl?: ReactNode;
  headAction?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const headingId = `bbdocs${useId().replace(/:/g, "")}`;
  return (
    <section className={cx("bb-list bb-cut @container w-full", className)} style={cardCodeStyle(title)} aria-labelledby={headingId}>
      <div className="bb-list__head standard:flex-wrap standard:gap-2">
        <h3 id={headingId} className="bb-section m-0 standard:text-[15px]">
          {title}
          {count !== undefined && (
            <span className="bb-sr">
              , {count} {count === 1 ? "document" : "documents"}
            </span>
          )}
        </h3>
        {/* The count, the sort and the action, as the other cards: FUI puts the count in the top bar and the rest on the info bar. */}
        {count !== undefined || sortControl || headAction ? (
          <span className="flex shrink-0 flex-wrap items-center gap-2">
            {count !== undefined ? (
              <span className="bb-panel__meta bb-panel__meta--metric bb-mono" aria-hidden>
                {count}
              </span>
            ) : null}
            {sortControl || headAction ? (
              <span className="bb-panel__actions flex flex-wrap items-center gap-2">
                {sortControl}
                {headAction}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      <CardScroll className="bb-list__scroll">{children}</CardScroll>
    </section>
  );
}

/**
 * Documents with type icon, title, reference number, entity, date, status and quick actions.
 * Spec: design/components/standard/DocumentList.
 */
export function DocumentList({
  documents,
  title = "Documents",
  total,
  sort,
  sortOptions,
  onSortChange,
  headAction,
  onDownload,
  downloadingId,
  onView,
  onShare,
  onMore,
  onOpen,
  loading = false,
  error,
  onRetry,
  emptyTitle = "No documents yet",
  emptyText = "Payslips, letters and certificates appear here once they are issued.",
  emptyAction,
  className,
}: DocumentListProps) {
  const sortId = `bbsort${useId().replace(/:/g, "")}`;
  const ready = !loading && !error;

  const sortControl =
    ready && sortOptions && sortOptions.length > 1 && onSortChange && documents.length > 1 ? (
      <span className="flex items-center gap-2">
        <label htmlFor={sortId} className="bb-muted type-meta">
          Sort
        </label>
        <span className="bb-select">
          <select
            id={sortId}
            value={sort ?? sortOptions[0]?.value}
            onChange={(event) => onSortChange(event.target.value)}
            className="min-h-0 py-1 pl-2.5 type-meta"
          >
            {sortOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </span>
      </span>
    ) : undefined;

  const shell = (children: ReactNode, count?: number) => (
    <ListShell title={title} count={count} sortControl={sortControl} headAction={headAction} className={className}>
      {children}
    </ListShell>
  );

  if (loading) {
    return shell(
      <LoadingRegion label="Loading documents" className="flex flex-col gap-4 px-3 py-2.5">
        <SkeletonItem />
        <SkeletonItem />
        <SkeletonItem />
      </LoadingRegion>,
    );
  }

  if (error) {
    return shell(
      <EmptyState
        alert
        icon={CircleAlert}
        title="Could not load documents"
        action={
          onRetry ? (
            <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
              Retry
            </Button>
          ) : undefined
        }
      >
        {error}
      </EmptyState>,
    );
  }

  if (documents.length === 0) {
    return shell(
      <EmptyState icon={FileText} title={emptyTitle} action={emptyAction}>
        {emptyText}
      </EmptyState>,
      total ?? 0,
    );
  }

  return shell(
    <ul className="m-0 list-none p-0">
      {documents.map((doc) => {
        const look = DOCUMENT_KIND_LOOK[doc.kind];
        const Icon = look.icon;
        const issued = doc.status === "issued";
        const downloading = downloadingId === doc.id;
        return (
          <li key={doc.id} className="bb-doc relative grid-cols-[auto_minmax(0,1fr)_auto] @[30rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
            <span className="bb-icon-tile" style={{ "--tone": look.tone } as CSSProperties} aria-hidden>
              <Icon className="bb-ico" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col">
              {doc.href ? (
                <a href={doc.href} className={cx("type-ui truncate font-medium", STRETCH)}>
                  {doc.title}
                </a>
              ) : onOpen ? (
                <button
                  type="button"
                  className={cx("type-ui cursor-pointer truncate text-left font-medium", STRETCH)}
                  onClick={() => onOpen(doc)}
                >
                  {doc.title}
                </button>
              ) : (
                <span className="type-ui truncate font-medium">{doc.title}</span>
              )}
              <RefLine doc={doc} />
              {/* Narrow lists move the status under the title so the title keeps its room. */}
              <StatusTag status={issued ? "issued" : "draft"} onPanel className="mt-1 self-start @[30rem]:hidden" />
            </span>
            <StatusTag status={issued ? "issued" : "draft"} onPanel className="hidden @[30rem]:inline-flex" />
            <span className="bb-doc__actions relative z-[1]">
              {issued && onDownload && (
                <IconButton
                  label={downloading ? `Preparing ${doc.title}` : `Download ${doc.title}`}
                  tooltip={downloading ? "Preparing PDF..." : "Download PDF"}
                  icon={Download}
                  size="sm"
                  disabled={downloading}
                  aria-busy={downloading || undefined}
                  onClick={() => onDownload(doc)}
                />
              )}
              {onView && (
                <IconButton
                  className={onMore ? "hidden @[30rem]:inline-flex" : undefined}
                  label={`View ${doc.title}`}
                  tooltip={issued ? "View" : "Preview draft"}
                  icon={Eye}
                  size="sm"
                  onClick={() => onView(doc)}
                />
              )}
              {issued && onShare && (
                <IconButton
                  className={onMore ? "hidden @[30rem]:inline-flex" : undefined}
                  label={`Share ${doc.title}`}
                  tooltip="Share"
                  icon={Share2}
                  size="sm"
                  onClick={() => onShare(doc)}
                />
              )}
              {onMore && (
                <IconButton
                  label={`More for ${doc.title}`}
                  tooltip="More"
                  icon={Ellipsis}
                  size="sm"
                  aria-haspopup="menu"
                  onClick={(event: MouseEvent<HTMLButtonElement>) => onMore(doc, event.currentTarget)}
                />
              )}
            </span>
          </li>
        );
      })}
    </ul>,
    total ?? documents.length,
  );
}
