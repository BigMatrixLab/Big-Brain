"use client";

import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Alert, EmptyState, Panel, StatusTag, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { STATUS_TAG, countLines, weekName, weekRange } from "@/modules/logbook/lib/week-format";
import { TabData } from "./profile-parts";

export function LogBookTab({ personId, first }: { personId: string; first: string }) {
  const log = useResource(() => api.people.profileLogBook(personId), [personId]);
  return (
    <TabData resource={log} label="their Log Book">
      {(data) =>
        data.exempt ? (
          <Alert tone="info" title="No weekly Log Book">
            {first} does not write a weekly log.
          </Alert>
        ) : (
          <Panel title="Last 10 weeks" icon={BookOpen} meta={`${data.weeks.length} weeks`}>
            {data.weeks.length === 0 ? (
              <EmptyState icon={BookOpen} title="No weeks yet" headingLevel={4}>
                Weeks show here once {first} has a Log Book.
              </EmptyState>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0" aria-label="Log Book weeks">
                {data.weeks.map((w) => (
                  <li key={w.weekId}>
                    <Link href={routes.logBookPerson(personId)} className={cx(ROW_LINK, "flex-wrap")}>
                      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                        <span className="bb-row__title type-ui font-semibold">{weekName(w.weekId)}</span>
                        <span className="bb-row__meta bb-muted type-meta">
                          {weekRange(w.weekId)} · {countLines(w.lineCount)}
                        </span>
                      </span>
                      {w.status !== "exempt" ? <StatusTag status={STATUS_TAG[w.status]} onPanel /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )
      }
    </TabData>
  );
}
