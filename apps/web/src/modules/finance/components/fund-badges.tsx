"use client";

import { Building2, CircleCheck, CircleDashed, CircleX, Clock, FlaskConical, Lock } from "lucide-react";
import type { FundStatus, FundTag, TransactionStatus } from "@big-brain/types";
import { StatusTag, type StatusTone } from "@big-brain/ui";
import { FUND_STATUS_LABEL, FUND_TAGS, REGISTER_STATUS_LABEL, TAG_LABEL } from "../lib/fund-view";

const REGISTER_TONE: Record<TransactionStatus, StatusTone> = { planned: "neutral", pending: "amber", approved: "done", void: "red" };
const REGISTER_ICON = { planned: CircleDashed, pending: Clock, approved: CircleCheck, void: CircleX } as const;

/** Expense register status: icon and word as well as colour. */
export function RegisterStatus({ status }: { status: TransactionStatus }) {
  return (
    <StatusTag tone={REGISTER_TONE[status]} icon={REGISTER_ICON[status]}>
      {REGISTER_STATUS_LABEL[status]}
    </StatusTag>
  );
}

const FUND_TONE: Record<FundStatus, StatusTone> = { planned: "neutral", active: "done", closed: "neutral" };
const FUND_ICON = { planned: CircleDashed, active: CircleCheck, closed: Lock } as const;

export function FundStatusTag({ status }: { status: FundStatus }) {
  return (
    <StatusTag tone={FUND_TONE[status]} icon={FUND_ICON[status]}>
      {FUND_STATUS_LABEL[status]}
    </StatusTag>
  );
}

const TAG_ICON = { lab_grant: FlaskConical, company_fund: Building2 } as const;

/** Lab grant and Company fund badges, in a fixed order. */
export function FundTags({ tags }: { tags: readonly FundTag[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {FUND_TAGS.filter((t) => tags.includes(t)).map((t) => (
        <StatusTag key={t} tone="neutral" icon={TAG_ICON[t]}>
          {TAG_LABEL[t]}
        </StatusTag>
      ))}
    </span>
  );
}
