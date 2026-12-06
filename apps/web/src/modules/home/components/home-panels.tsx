"use client";

import Link from "next/link";
import { BookOpen, Calendar, ChevronRight, CircleCheck, CircleDashed, FolderKanban, Pencil } from "lucide-react";
import type { DashboardCard, DashboardMeeting, HomeLogBook } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Alert, EmptyState, NotificationFeed, Panel, StatusTag, WeekRail, cx, dueStatus } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { PersonLink } from "@/shared/people/person-link";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useShell } from "@/shell/shell-context";
import { useClientLinkClick } from "@/modules/dashboards/components/client-links";
import { CardRow, MeetingSchedule, ViewAllLink } from "@/modules/dashboards/components/pieces";
import { logBookAction, missingWeeksText, plural } from "@/modules/dashboards/lib/dashboard-format";
import { toFeedItem } from "@/modules/notifications/components/to-feed-item";

/** A Link styled as a button. Links go somewhere, so they stay links. */
function ButtonLink({ href, variant, icon: Icon, children }: { href: string; variant: "solid" | "secondary" | "default"; icon?: typeof Pencil; children: string }) {
  return (
    <Link href={href} className={cx("bb-btn", variant !== "default" && `bb-btn--${variant}`)}>
      {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      {children}
    </Link>
  );
}

/** This week's Log Book: the rail, where the week stands, and the next step. Hidden for the CEO. */
export function LogBookPanel({ log }: { log: HomeLogBook }) {
  const action = logBookAction(log.state);
  const missing = log.missingWeeks.length;
  const logged = new Set(log.loggedDays).size;
  const firstMissing = log.missingWeeks[0];
  const status =
    log.state === "submitted" ? (
      <StatusTag status="submitted" />
    ) : log.state === "draft" ? (
      <StatusTag status="draft" />
    ) : (
      <StatusTag tone="neutral" icon={CircleDashed}>
        {action.word}
      </StatusTag>
    );
  const detail =
    log.state === "submitted" && log.submittedAt
      ? formatDateTime(log.submittedAt)
      : log.state === "draft"
        ? `${plural(log.lineCount, "line")} so far, not submitted`
        : "Nothing written yet";

  return (
    <Panel title="This week's log" headingLevel={2} icon={BookOpen} meta={`${logged} / 5 days`} className="bb-home__log">
      <div className="flex flex-col gap-4">
        <div className="bb-logsum flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
          <WeekRail week={log.week.weekId} loggedDays={log.loggedDays} submitted={log.state === "submitted"} className="min-w-0 flex-1" />
          <div className="bb-logsum__readout flex shrink-0 flex-col gap-2 md:w-60 standard:md:items-end standard:md:text-right">
            <span className="bb-logsum__label standard:hidden" aria-hidden>
              Status
            </span>
            <span className="flex flex-wrap items-center gap-2 standard:md:justify-end fui:flex-col fui:items-start fui:gap-1.5">
              {status}
              <span className="bb-logsum__detail bb-muted type-meta">{detail}</span>
            </span>
            <ButtonLink href={routes.logBook} variant={action.solid ? "solid" : "secondary"} icon={Pencil}>
              {action.label}
            </ButtonLink>
          </div>
        </div>
        {missing > 0 && firstMissing ? (
          <Alert
            tone="danger"
            titleAs="h3"
            title={`${plural(missing, "earlier week")} not logged`}
            actions={
              <Link href={`${routes.logBook}?week=${encodeURIComponent(firstMissing.weekId)}`} className="bb-btn bb-btn--secondary bb-btn--sm">
                Fill in missing weeks
              </Link>
            }
          >
            {missingWeeksText(log.missingWeeks)}. You can still fill {missing === 1 ? "it" : "them"} in; {missing === 1 ? "it" : "they"} will be marked Late.
          </Alert>
        ) : null}
      </div>
    </Panel>
  );
}

/** Cards assigned to me that are overdue or due within 7 days. */
export function MyCardsPanel({ cards, now }: { cards: DashboardCard[]; now: number }) {
  const overdue = cards.filter((c) => c.dueAt && dueStatus(c.dueAt, { now }).state === "overdue").length;
  return (
    <Panel
      title="My cards"
      className="bb-home__cards"
      headingLevel={2}
      icon={FolderKanban}
      meta={cards.length > 0 ? (overdue > 0 ? `${overdue} overdue` : "Next 7 days") : undefined}
      actions={<ViewAllLink href={routes.projects} label="View all projects" />}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {cards.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          tone="success"
          title="Nothing due this week"
          action={<ButtonLink href={routes.projects} variant="secondary">Go to Projects</ButtonLink>}
        >
          Cards assigned to you that are overdue or due in the next 7 days show up here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Cards due soon">
          {cards.map((card) => (
            <li key={card.id}>
              <CardRow card={card} now={now} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** My meetings today and in the next 7 days. */
export function MeetingsPanel({ today, upcoming, now }: { today: DashboardMeeting[]; upcoming: DashboardMeeting[]; now: number }) {
  const all = [...today, ...upcoming];
  const left = today.filter((m) => Date.parse(m.end) > now).length;
  return (
    <Panel
      title="Meetings"
      className="bb-home__meetings"
      headingLevel={2}
      icon={Calendar}
      meta={all.length > 0 ? (left > 0 ? `${left} more today` : "Next 7 days") : undefined}
      actions={<ViewAllLink href={routes.meetings} label="View all meetings" />}
    >
      {all.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title="No meetings this week"
          action={<ButtonLink href={routes.meetings} variant="secondary">Go to Meetings</ButtonLink>}
        >
          Meetings you organise or are invited to show up here.
        </EmptyState>
      ) : (
        <MeetingSchedule meetings={all} now={now} />
      )}
    </Panel>
  );
}

/** The five newest notifications, with a link to the rest. */
export function RecentNotifications() {
  const list = useResource(() => api.notifications.list(), []);
  const { refreshUnread } = useShell();
  const onClick = useClientLinkClick();
  const items = list.status === "ready" ? list.data.slice(0, 5).map((n) => toFeedItem(n)) : [];

  const open = (id: string) => {
    if (list.status !== "ready" || list.data.find((n) => n.id === id)?.readAt !== null) return;
    const now = new Date().toISOString();
    list.setData((all) => all.map((n) => (n.id === id ? { ...n, readAt: now } : n)));
    api.notifications
      .markRead([id])
      .then(refreshUnread)
      .catch(() => undefined);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2" onClick={onClick}>
      <NotificationFeed
        items={items}
        title="Notifications"
        className="bb-home__notifs"
        headingLevel={2}
        loading={list.status === "loading"}
        error={list.status === "error" ? list.error.message : undefined}
        onRetry={list.reload}
        onOpen={(item) => open(item.id)}
        renderActor={(actor) => (actor.id ? <PersonLink person={{ id: actor.id, name: actor.name }} /> : actor.name)}
        footer={
          <Link href={routes.notifications} className="bb-list__footlink bb-link standard:type-ui">
            View all notifications
            <ChevronRight className="bb-ico" aria-hidden />
          </Link>
        }
      />
    </div>
  );
}
