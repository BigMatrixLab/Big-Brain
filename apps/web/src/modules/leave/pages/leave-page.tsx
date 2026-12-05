"use client";

import { useState, type ReactNode } from "react";
import { Pencil, Plus, SendHorizontal } from "lucide-react";
import type { LeaveRequest } from "@big-brain/types";
import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import { Button, Tabs, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { MyLeavePanel } from "../components/my-leave-panel";
import { RequestFormModal } from "../components/request-form-modal";
import { LeaveRequestSheet } from "../components/request-sheet";
import { RequestsPanel } from "../components/requests-panel";
import { SettingsPanel } from "../components/settings-panel";
import { TeamCalendar } from "../components/team-calendar";
import { useLeaveActions } from "../components/use-leave-actions";
import { isMonthKey, monthOfDay, rangeLabel, requestSummary, SUPERADMIN_TABS, type LeaveTab } from "../lib/leave-view";

/**
 * Leave (docs/01-product/leave-plan.md). Everyone asks for leave, sees their balances and the team calendar.
 * Superadmins also decide requests, record leave for someone and manage types, holidays and balances.
 * `?tab=` picks the tab, `?request=` opens a request, `?month=2026-11` picks the calendar month.
 */
export default function LeavePage() {
  const { can } = useViewer();
  const { toast } = useToast();
  const superadmin = can("superadmin");
  const [params, updateParams] = useQueryParams();
  const asked = params.get("tab") as LeaveTab | null;
  const tab: LeaveTab = asked === "calendar" || (superadmin && asked && SUPERADMIN_TABS.includes(asked)) ? asked : "mine";
  const requestId = params.get("request");
  const currentMonth = monthOfDay(dhakaDayKey(Date.now()));
  const monthParam = params.get("month");
  const month = isMonthKey(monthParam) ? monthParam : currentMonth;

  const me = useResource(() => api.leave.me(), []);
  const all = useResource(() => (superadmin ? api.leave.listRequests() : Promise.resolve([] as LeaveRequest[])), [superadmin]);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<"ask" | "record" | null>(null);

  // Loads again without the skeleton, so a change does not make the page flash.
  const refresh = () => {
    setVersion((n) => n + 1);
    void api.leave.me().then(me.setData, () => me.reload());
    if (superadmin) void api.leave.listRequests().then(all.setData, () => all.reload());
  };
  const actions = useLeaveActions(refresh);

  const setTab = (next: LeaveTab) => updateParams({ tab: next === "mine" ? null : next });
  const open = (id: string | null) => updateParams({ request: id });

  const pendingCount = all.status === "ready" ? all.data.filter((r) => r.status === "pending").length : 0;
  const mineCount = me.status === "ready" ? me.data.requests.filter((r) => r.status === "pending").length : 0;

  const panels: Record<LeaveTab, ReactNode> = {
    mine: <MyLeavePanel me={me} onRetry={me.reload} actions={actions} onOpen={open} onAsk={() => setForm("ask")} />,
    calendar: <TeamCalendar month={month} onMonthChange={(next) => updateParams({ month: next === currentMonth ? null : next })} />,
    requests: <RequestsPanel all={all} onRetry={all.reload} actions={actions} onOpen={open} onRecord={() => setForm("record")} />,
    settings: <SettingsPanel />,
  };

  return (
    <>
      <div className="bb-cq bb-leave">
      <PageHeader
        title="Leave"
        description="Ask for time off, see who is away and how many days you have left."
        actions={
          <Button variant="solid" icon={Plus} onClick={() => setForm("ask")}>
            Ask for leave
          </Button>
        }
      />
      <Tabs
        label="Leave"
        value={tab}
        onValueChange={(id) => setTab(id as LeaveTab)}
        items={[
          { id: "mine", label: "My leave", count: mineCount > 0 ? mineCount : undefined, countLabel: `${mineCount} pending` },
          { id: "calendar", label: "Team calendar" },
          ...(superadmin
            ? [
                { id: "requests", label: "Requests", count: pendingCount > 0 ? pendingCount : undefined, countAlert: true, countLabel: `${pendingCount} waiting` },
                { id: "settings", label: "Settings" },
              ]
            : []),
        ]}
        className="mb-4"
        panelClassName="flex flex-col gap-4"
      >
        {panels[tab]}
      </Tabs>
      </div>

      <RequestFormModal
        open={form !== null}
        mode={form ?? "ask"}
        onClose={() => setForm(null)}
        onSent={(created) => {
          const recorded = form === "record";
          setForm(null);
          refresh();
          toast(
            recorded
              ? { tone: "success", icon: Pencil, title: "Leave recorded", description: `${created.person.name}, ${requestSummary(created)}, ${rangeLabel(created.startOn, created.endOn, created.part)}` }
              : { tone: "success", icon: SendHorizontal, title: "Request sent", description: `${requestSummary(created)}, ${formatDayKey(created.startOn)}. You will be told when it is decided.` },
          );
        }}
      />
      <LeaveRequestSheet id={requestId} onClose={() => open(null)} actions={actions} version={version} />
      {actions.modals}
    </>
  );
}
