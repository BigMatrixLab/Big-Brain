"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Calendar, Check, CircleX, ExternalLink, PiggyBank, ReceiptText, type LucideIcon } from "lucide-react";
import { formatShortDate, formatTaka } from "@big-brain/shared";
import { Avatar, Button, StatusTag, cx } from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { KIND_WORD, deadlineLabel, leaveMeta, type ExpenseItem, type FundItem, type LeaveItem } from "../lib/approval-format";

type Kind = "expense" | "leave" | "fund_deadline";

const KIND_ICON: Record<Kind, LucideIcon> = { expense: ReceiptText, leave: Calendar, fund_deadline: PiggyBank };

/** The kind's icon and word together, so the kind is never colour only. */
function KindTag({ kind }: { kind: Kind }) {
  return (
    <StatusTag tone="neutral" icon={KIND_ICON[kind]}>
      {KIND_WORD[kind]}
    </StatusTag>
  );
}

/** One row of the inbox: what it is, who and when, and its actions underneath. */
function Row({ label, children, actions }: { label: string; children: ReactNode; actions: ReactNode }) {
  return (
    <li className="flex flex-col" aria-label={label}>
      <div className={cx(ROW_LINK, "items-start")}>{children}</div>
      <div className="flex flex-wrap gap-2 pb-2 pl-3 standard:pl-14 fui:pl-3">{actions}</div>
    </li>
  );
}

export interface DecideProps {
  busy: boolean;
  onApprove: () => void;
  onDecline: () => void;
}

function DecideButtons({ busy, onApprove, onDecline, canApprove = true }: DecideProps & { canApprove?: boolean }) {
  return (
    <>
      {canApprove ? (
        <Button size="sm" variant="secondary" icon={Check} onClick={onApprove} busy={busy} busyLabel="Approving...">
          Approve
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" icon={CircleX} onClick={onDecline} disabled={busy}>
        Decline
      </Button>
    </>
  );
}

const TITLE_LINK = "bb-row__title type-ui truncate font-semibold text-text no-underline hover:underline";

export function ExpenseRow({ item, own, ...decide }: DecideProps & { item: ExpenseItem; own: boolean }) {
  return (
    <Row label={`Expense request ${item.reference}, ${item.purpose}`} actions={<DecideButtons {...decide} canApprove={!own} />}>
      <Avatar name={item.requester.name} color={item.requester.role.color} src={item.requester.avatarUrl} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          <Link href={routes.expenseRequest(item.id)} className={TITLE_LINK}>
            {item.purpose}
          </Link>
          <span className="bb-row__amount bb-mono shrink-0 tabular-nums standard:type-ui">
            <span className="bb-sr">, </span>
            <span className="font-semibold">{formatTaka(item.amountPoisha)}</span>
          </span>
        </span>
        <span className="bb-row__meta bb-muted type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
          <KindTag kind="expense" />
          <span>
            <span className="bb-sr">from </span>
            <PersonLink person={item.requester} colored />
            <span aria-hidden> · </span>
            <span className="bb-sr">, sent </span>
            {formatShortDate(item.submittedAt)}
          </span>
        </span>
      </span>
    </Row>
  );
}

export function LeaveRow({ item, ...decide }: DecideProps & { item: LeaveItem }) {
  return (
    <Row label={`Leave request from ${item.requester.name}`} actions={<DecideButtons {...decide} />}>
      <Avatar name={item.requester.name} color={item.requester.role.color} src={item.requester.avatarUrl} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link href={routes.leaveRequest(item.id, "requests")} className={TITLE_LINK}>
          {leaveMeta(item)}
        </Link>
        <span className="bb-row__meta bb-muted type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
          <KindTag kind="leave" />
          <span>
            <span className="bb-sr">from </span>
            <PersonLink person={item.requester} colored />
            <span aria-hidden> · </span>
            <span className="bb-sr">, sent </span>
            {formatShortDate(item.submittedAt)}
          </span>
        </span>
      </span>
    </Row>
  );
}

export function FundRow({ item, today }: { item: FundItem; today: string }) {
  return (
    <Row
      label={`Funding call ${item.title}`}
      actions={
        <Link href={routes.fundCall(item.id)} className="bb-btn bb-btn--ghost bb-btn--sm">
          <ExternalLink className="bb-ico" aria-hidden />
          Open
          <span className="bb-sr"> {item.title}</span>
        </Link>
      }
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="bb-row__title type-ui truncate font-semibold">{item.title}</span>
        <span className="bb-row__meta bb-muted type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
          <KindTag kind="fund_deadline" />
          <span>
            {item.funder}
            <span aria-hidden> · </span>
            {deadlineLabel(item.closesOn, today)}
          </span>
        </span>
      </span>
    </Row>
  );
}
