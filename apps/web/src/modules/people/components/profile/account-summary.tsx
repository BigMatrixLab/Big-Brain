"use client";

import { BookOpen, Clock, User } from "lucide-react";
import type { AccountSession, LogBookWeekSummary, PersonAccount } from "@big-brain/types";
import { formatDate, formatDateTime, formatRelative } from "@big-brain/shared";
import { MiniBars, StatCard, StatusTag } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { weekShortName } from "@/modules/logbook/lib/week-format";
import { EntityList, LevelLabel, TwoFactorTag } from "../person-badges";
import { STATUS_LABEL, shortName } from "../../lib/labels";

const WEEK_TONE = { submitted: "success", late: "attention", missing: "danger", draft: "muted" } as const;

/** The KPI row, as on the Dashboard and Finance: account, last active and the Log Book, each with facts or a small chart. */
export function AccountSummary({
  person,
  sessions,
  weeks,
}: {
  person: PersonAccount;
  sessions: ResourceResult<AccountSession[]> | null;
  weeks: ResourceResult<LogBookWeekSummary[]>;
}) {
  const first = shortName(person.name);
  const list = sessions?.status === "ready" ? sessions.data : [];
  const latest = [...list].sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt))[0];
  const phones = list.filter((s) => s.device !== "desktop").length;
  const history = weeks.status === "ready" ? [...weeks.data].reverse().filter((w) => w.status !== "exempt") : [];
  const counted = history.filter((w) => w.status !== "draft");
  const onTime = counted.filter((w) => w.status === "submitted").length;
  const missing = counted.filter((w) => w.status === "missing").length;
  const late = counted.filter((w) => w.status === "late").length;

  return (
    <section aria-label="Summary" className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 [&>*]:min-w-0">
      <StatCard
        className="bb-stat--stack"
        label="Account"
        icon={User}
        tone={person.status === "active" ? "success" : person.status === "invited" ? "attention" : "muted"}
        value={STATUS_LABEL[person.status]}
        footer={
          <span className="bb-muted">
            {person.status === "invited" ? `Invited ${formatDate(person.invitedAt ?? person.joinedAt)}` : `Joined ${formatDate(person.joinedAt)}`}
          </span>
        }
        chart={
          <dl className="bb-statfacts">
            <div>
              <dt>Two-step sign-in</dt>
              <dd>
                <TwoFactorTag enabled={person.twoFactorEnabled} level={person.level} onPanel />
              </dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd>
                <LevelLabel level={person.level} />
              </dd>
            </div>
            <div>
              <dt>Entities</dt>
              <dd>
                <EntityList ids={person.entityIds} />
              </dd>
            </div>
          </dl>
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Last active"
        icon={Clock}
        tone={person.lastActiveAt ? "accent" : "muted"}
        value={person.lastActiveAt ? formatRelative(person.lastActiveAt) : "Never"}
        footer={<span className="bb-muted">{person.lastActiveAt ? formatDateTime(person.lastActiveAt) : `${first} has not signed in yet`}</span>}
        chart={
          <dl className="bb-statfacts">
            <div>
              <dt>Signed-in devices</dt>
              <dd>{person.sessionCount}</dd>
            </div>
            <div>
              <dt>Passkeys</dt>
              <dd>{person.passkeyCount}</dd>
            </div>
            {sessions ? (
              <>
                <div>
                  <dt>Devices</dt>
                  <dd>
                    {list.length - phones} <small>{list.length - phones === 1 ? "computer" : "computers"}</small> {phones} <small>{phones === 1 ? "phone" : "phones"}</small>
                  </dd>
                </div>
                <div>
                  <dt>Latest place</dt>
                  <dd>{latest ? latest.city : "-"}</dd>
                </div>
              </>
            ) : null}
          </dl>
        }
      />
      {person.logBookExempt ? (
        <StatCard
          className="bb-stat--stack"
          label="Log Book"
          icon={BookOpen}
          tone="muted"
          value="Exempt"
          footer={<span className="bb-muted">The CEO does not write a weekly log</span>}
        />
      ) : (
        <StatCard
          className="bb-stat--stack"
          label="Log Book"
          icon={BookOpen}
          tone={missing > 0 ? "danger" : late > 0 ? "attention" : "success"}
          href={routes.logBookPerson(person.id)}
          loading={weeks.status === "loading"}
          value={onTime}
          of={`/ ${counted.length} on time`}
          footer={
            missing > 0 || late > 0 ? (
              <span className="contents">
                {missing > 0 ? <StatusTag status="missing">{missing} missing</StatusTag> : null}
                {late > 0 ? <StatusTag status="late">{late} late</StatusTag> : null}
              </span>
            ) : (
              <span className="bb-muted">Every week on time</span>
            )
          }
          chart={
            history.length > 0 ? (
              <MiniBars
                bars={history.map((w) => ({
                  id: w.weekId,
                  label: weekShortName(w.weekId),
                  value: w.status === "draft" ? 0.4 : 1,
                  valueText: w.status.charAt(0).toUpperCase() + w.status.slice(1),
                  tone: WEEK_TONE[w.status as keyof typeof WEEK_TONE] ?? "muted",
                }))}
                max={1}
                highlight={history.length - 1}
                label={`Log Book, last ${history.length} weeks: ${history.map((w) => `${weekShortName(w.weekId)} ${w.status}`).join(", ")}`}
              />
            ) : null
          }
        />
      )}
    </section>
  );
}
