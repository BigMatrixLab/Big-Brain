"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, Clock, Plus, Undo2 } from "lucide-react";
import type { FundOpportunity } from "@big-brain/types";
import { deadlineState, dhakaDayKey, formatDayKey, formatTaka, formatTakaCompact, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_HINT, FUND_STAGE_LABEL, FUND_STAGES } from "@big-brain/shared";
import { Button, Chip, EmptyState, KanbanLane, StatusTag, useToast, type KanbanCardData, type KanbanLaneRef } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { ApproveModal, RejectModal } from "../components/decision-modals";
import { OpportunityFormModal } from "../components/opportunity-form-modal";
import { byLane, laneTotal, summarize } from "../lib/tracker-view";

/** Fund tracker: funding calls from Found to Approved (opens a fund in Finance) or Rejected. Superadmin only. */
export default function FundTrackerPage() {
  return (
    <RequireLevel level="superadmin" fallback={<TrackerNoAccess />}>
      <Tracker />
    </RequireLevel>
  );
}

function TrackerNoAccess() {
  usePageTitle("Fund tracker");
  return <NoAccess>The Fund tracker is limited to Superadmins.</NoAccess>;
}

/** The tags at the foot of a card: type, entity, then the deadline or the decision. */
function CardExtra({ card, today }: { card: FundOpportunity; today: string }) {
  const deadline = deadlineState(card.closesOn, today);
  return (
    <>
      <Chip label={FUND_OPPORTUNITY_TYPE_LABEL[card.type]} />
      <Chip label={card.entityId === "lab" ? "Lab" : "Company"} />
      {card.stage === "approved" && card.fund ? (
        <Link className="bb-link type-meta inline-flex items-center gap-1 font-semibold" href={routes.fund(card.fund.id)}>
          <CircleCheck className="bb-ico" aria-hidden />
          Open fund{card.fund.code ? ` ${card.fund.code}` : ""}
        </Link>
      ) : card.stage === "rejected" ? (
        <StatusTag tone="red" icon={CircleX}>
          Not funded{card.rejectionReason ? `: ${card.rejectionReason}` : ""}
        </StatusTag>
      ) : card.stage === "applied" && card.appliedOn ? (
        <span className="bb-muted type-meta">Applied {formatDayKey(card.appliedOn)}</span>
      ) : deadline === "overdue" ? (
        <StatusTag tone="red" icon={Clock}>
          Closed {formatDayKey(card.closesOn ?? "")}
        </StatusTag>
      ) : deadline === "soon" || deadline === "today" ? (
        <StatusTag tone="amber" icon={Clock}>
          {deadline === "today" ? "Closes today" : `Closes ${formatDayKey(card.closesOn ?? "")}`}
        </StatusTag>
      ) : card.closesOn ? (
        <span className="bb-muted type-meta">Closes {formatDayKey(card.closesOn)}</span>
      ) : null}
    </>
  );
}

function Tracker() {
  const router = useRouter();
  const { toast } = useToast();
  const { entity } = useEntityFilter();
  const today = dhakaDayKey(Date.now());
  const board = useResource(() => api.fundTracker.list({ entity }), [entity]);
  const [editing, setEditing] = useState<FundOpportunity | "new" | null>(null);
  const [approving, setApproving] = useState<FundOpportunity | null>(null);
  const [rejecting, setRejecting] = useState<FundOpportunity | null>(null);

  const cards = useMemo(() => (board.status === "ready" ? board.data : []), [board.status, board.data]);
  const lanes = byLane(cards);
  const laneRefs: KanbanLaneRef[] = FUND_STAGES.map((s) => ({ id: s, name: FUND_STAGE_LABEL[s], count: lanes[s].length }));
  const summary = summarize(cards, today);

  const replace = (updated: FundOpportunity) => board.setData((rows) => [...rows.filter((r) => r.id !== updated.id), updated]);

  const move = async (cardId: string, toLane: string, index: number) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.stage === toLane && toLane !== "found" && toLane !== "applying" && toLane !== "applied")) return;
    if (card.stage === "approved") {
      toast({ tone: "info", title: "This call is approved", description: "Its fund is open in Finance. Close the fund there instead." });
      return;
    }
    if (toLane === "approved") return setApproving(card);
    if (toLane === "rejected" && card.stage !== "rejected") return setRejecting(card);
    try {
      replace(await api.fundTracker.move(card.id, { stage: toLane as "found" | "applying" | "applied" | "rejected", index }));
    } catch (error) {
      toast({ tone: "danger", title: "Not moved", description: error instanceof Error ? error.message : "Try again in a moment." });
      board.reload();
    }
  };

  const archive = async (card: FundOpportunity) => {
    setEditing(null);
    try {
      await api.fundTracker.archive(card.id);
      board.setData((rows) => rows.filter((r) => r.id !== card.id));
      toast({
        tone: "info",
        icon: Undo2,
        title: `${card.title} archived`,
        onUndo: () => void api.fundTracker.restore(card.id).then(replace, () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." })),
      });
    } catch (error) {
      toast({ tone: "danger", title: "Not archived", description: error instanceof Error ? error.message : "Try again in a moment." });
    }
  };

  const toCard = (c: FundOpportunity): KanbanCardData => ({
    id: c.id,
    title: c.title,
    subtitle: c.funder,
    figure: formatTaka(c.amountPoisha),
    assignees: c.owner ? [{ id: c.owner.id, name: c.owner.name, role: { name: c.owner.role.name, color: c.owner.role.color }, avatarUrl: c.owner.avatarUrl }] : [],
    extra: <CardExtra card={c} today={today} />,
  });

  return (
    <>
      <PageHeader
        title="Fund tracker"
        breadcrumbs={[{ label: "Finance", href: routes.finance }]}
        description="Funding calls from found to approved. Approving a call opens it as a fund in Finance."
        actions={
          <Button variant="solid" icon={Plus} onClick={() => setEditing("new")}>
            Add call
          </Button>
        }
      />
      {board.status === "error" ? (
        <PageError error={board.error} onRetry={board.reload} title="Could not load the Fund tracker" />
      ) : (
        <div className="flex flex-col gap-4">
          <section aria-label="Pipeline summary" className="bb-panel bb-cut flex flex-wrap gap-x-8 gap-y-2 px-4 py-3 type-ui">
            <span>
              <span className="bb-muted">In the pipeline </span>
              <span className="bb-mono font-semibold">{formatTakaCompact(summary.pipelinePoisha)}</span>
              <span className="bb-muted"> · {summary.pipelineCount} calls</span>
            </span>
            <span>
              <span className="bb-muted">Approved this year </span>
              <span className="bb-mono font-semibold text-success">{formatTakaCompact(summary.approvedPoisha)}</span>
              <span className="bb-muted"> · {summary.approvedCount} funds opened</span>
            </span>
            <span>
              <span className="bb-muted">Success rate </span>
              <span className="bb-mono font-semibold">{summary.successPct === null ? "-" : `${summary.successPct}%`}</span>
              <span className="bb-muted"> · {summary.decided} decided</span>
            </span>
            <span>
              <span className="bb-muted">Next deadline </span>
              {summary.next ? (
                <>
                  <span className="font-semibold text-attention">{formatDayKey(summary.next.closesOn)}</span>
                  <span className="bb-muted"> · {summary.next.title}</span>
                </>
              ) : (
                <span className="bb-muted">None</span>
              )}
            </span>
          </section>
          {board.status === "ready" && cards.length === 0 ? (
            <EmptyState
              icon={Plus}
              title="No funding calls yet"
              panel
              action={
                <Button icon={Plus} onClick={() => setEditing("new")}>
                  Add call
                </Button>
              }
            >
              Add a grant, fellowship or tender you might apply for, then move it along as the application goes.
            </EmptyState>
          ) : (
            <div className="flex items-start gap-3 overflow-x-auto pb-2" aria-label="Fund tracker board">
              {FUND_STAGES.map((stage) => (
                <div key={stage} className="flex w-[272px] flex-none flex-col gap-2">
                  <KanbanLane
                    lane={{ id: stage, name: FUND_STAGE_LABEL[stage], meta: laneTotal(lanes[stage]) }}
                    cards={lanes[stage].map(toCard)}
                    lanes={laneRefs}
                    onMove={(cardId, toLane, index) => void move(cardId, toLane, index)}
                    onOpenCard={(id) => setEditing(cards.find((c) => c.id === id) ?? null)}
                    loading={board.status === "loading"}
                  />
                  <p className="bb-muted type-meta m-0 px-1">{FUND_STAGE_HINT[stage]}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <OpportunityFormModal
        open={editing !== null}
        card={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={(saved, mode) => {
          setEditing(null);
          replace(saved);
          toast({ tone: "success", title: mode === "added" ? `${saved.title} added to Found` : "Call saved" });
        }}
        onArchive={(card) => void archive(card)}
      />
      <ApproveModal
        card={approving}
        onClose={() => setApproving(null)}
        onApproved={(card) => {
          setApproving(null);
          replace(card);
          toast({
            tone: "success",
            icon: CircleCheck,
            title: `${card.fund?.name ?? card.title} opened in Finance`,
            description: "Add the PI, RAs and award ID with Edit details.",
            action: card.fund ? { label: "Open fund", onClick: () => router.push(routes.fund(card.fund?.id ?? "")) } : undefined,
          });
        }}
      />
      <RejectModal
        card={rejecting}
        onClose={() => setRejecting(null)}
        onRejected={(card) => {
          setRejecting(null);
          replace(card);
          toast({ tone: "info", icon: CircleX, title: `${card.title} moved to Rejected` });
        }}
      />
    </>
  );
}
