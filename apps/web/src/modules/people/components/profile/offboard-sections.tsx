"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Alert, Select, type SelectOption } from "@big-brain/ui";
import { formatDateTime, formatTaka } from "@big-brain/shared";
import type { Offboarding, Person, PersonRef } from "@big-brain/types";
import { routes } from "@/shared/nav/routes";
import { CANCEL, KEEP, UNASSIGN, leadKey, requestKey, type OffboardChoices } from "../../lib/offboard-plan";

type Section = "cards" | "leads" | "meetings" | "requests" | "fundCalls";

export interface SectionProps {
  held: Offboarding;
  choices: OffboardChoices;
  /** Everyone who could take something over, for the pickers that are not tied to a project. */
  everyone: Person[];
  set: (section: Section, key: string, value: string) => void;
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <div className="flex flex-col gap-0.5">
        <h3 className="bb-label m-0">{title}</h3>
        {hint ? <p className="bb-muted type-meta m-0">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

const named = (people: readonly Pick<PersonRef, "id" | "name">[], skip: string): SelectOption[] => people.filter((p) => p.id !== skip).map((p) => ({ value: p.id, label: p.name }));

export function CardsSection({ held, choices, set }: SectionProps) {
  if (held.cards.length === 0) return null;
  return (
    <Block title={`Open cards (${held.cards.length})`} hint="Left as is, the card stays assigned to them.">
      {held.cards.map((card) => (
        <Select
          key={card.id}
          label={`${card.reference} ${card.title}`}
          value={choices.cards[card.id] ?? KEEP}
          onChange={(e) => set("cards", card.id, e.currentTarget.value)}
          options={[
            { value: KEEP, label: "Leave as is" },
            { value: UNASSIGN, label: "Unassign" },
            ...named(held.projectMembers[card.project.id] ?? [], held.person.id).map((o) => ({ ...o, label: `Reassign to ${o.label}` })),
          ]}
          hint={card.project.name}
        />
      ))}
    </Block>
  );
}

export function LeadershipSection({ held, choices, set }: SectionProps) {
  if (held.leadership.length === 0) return null;
  return (
    <Block title="Projects they lead" hint="A project must keep a Lead and an Overseer.">
      {held.leadership.map((l) => (
        <Select
          key={leadKey(l.project.id, l.role)}
          label={`${l.project.name}, ${l.role === "lead" ? "Lead" : "Overseer"}`}
          value={choices.leads[leadKey(l.project.id, l.role)] ?? KEEP}
          onChange={(e) => set("leads", leadKey(l.project.id, l.role), e.currentTarget.value)}
          options={[{ value: KEEP, label: "Leave as is" }, ...named(held.projectMembers[l.project.id] ?? [], held.person.id).map((o) => ({ ...o, label: `Replace with ${o.label}` }))]}
          hint={l.replacementRequired ? "They are the only one in this role. Pick a replacement." : undefined}
        />
      ))}
    </Block>
  );
}

export function MeetingsSection({ held, choices, everyone, set }: SectionProps) {
  if (held.meetings.length === 0) return null;
  return (
    <Block title="Meetings they organise" hint="Invitees are told when a meeting is cancelled.">
      {held.meetings.map((m) => (
        <Select
          key={m.id}
          label={`${m.title}${m.series ? " (series)" : ""}`}
          value={choices.meetings[m.id] ?? KEEP}
          onChange={(e) => set("meetings", m.id, e.currentTarget.value)}
          options={[
            { value: KEEP, label: "Leave as is" },
            { value: CANCEL, label: m.series ? "Cancel the series" : "Cancel the meeting" },
            ...named(everyone, held.person.id).map((o) => ({ ...o, label: `Hand over to ${o.label}` })),
          ]}
          hint={`${formatDateTime(m.startsAt)}, ${m.inviteeCount} invited`}
        />
      ))}
    </Block>
  );
}

const REQUEST_OPTIONS: SelectOption[] = [
  { value: KEEP, label: "Leave pending" },
  { value: "approve", label: "Approve" },
  { value: "reject", label: "Reject" },
  { value: "cancel", label: "Cancel" },
];

export function RequestsSection({ held, choices, set }: SectionProps) {
  if (held.requests.length === 0) return null;
  return (
    <Block title="Pending requests" hint="Left pending, another Superadmin can still decide them.">
      {held.requests.map((r) => (
        <Select
          key={requestKey(r.kind, r.id)}
          label={r.label}
          value={choices.requests[requestKey(r.kind, r.id)] ?? KEEP}
          onChange={(e) => set("requests", requestKey(r.kind, r.id), e.currentTarget.value)}
          options={REQUEST_OPTIONS}
          hint={r.kind === "expense" ? `Expense request${r.amountPoisha !== undefined ? `, ${formatTaka(r.amountPoisha)}` : ""}` : "Leave request"}
        />
      ))}
    </Block>
  );
}

export function FundCallsSection({ held, choices, everyone, set }: SectionProps) {
  if (held.fundCalls.length === 0) return null;
  return (
    <Block title="Fund calls they own">
      {held.fundCalls.map((f) => (
        <Select
          key={f.id}
          label={f.title}
          value={choices.fundCalls[f.id] ?? KEEP}
          onChange={(e) => set("fundCalls", f.id, e.currentTarget.value)}
          options={[
            { value: KEEP, label: "Leave as is" },
            { value: UNASSIGN, label: "No owner" },
            ...named(everyone, held.person.id).map((o) => ({ ...o, label: `Reassign to ${o.label}` })),
          ]}
          hint={f.funder}
        />
      ))}
    </Block>
  );
}

/** Read-only notes: money owed (warning with a link to pay it) and channels. */
export function NotesSection({ held }: { held: Offboarding }) {
  const owed = held.moneyDue.duePoisha;
  return (
    <>
      {owed > 0 ? (
        <Alert
          tone="attention"
          title={`${formatTaka(owed)} is still owed to them`}
          actions={
            <Link href={routes.expenseRequests} className="bb-btn bb-btn--secondary bb-btn--sm">
              Pay in Finance
            </Link>
          }
        >
          Approved expenses not yet paid. Offboarding does not pay them.
        </Alert>
      ) : null}
      <p className="bb-muted type-meta m-0">
        {held.channelCount === 0
          ? "They are not in any channel."
          : `They leave ${held.channelCount} ${held.channelCount === 1 ? "channel" : "channels"} when deactivated. Their messages stay as history.`}
      </p>
    </>
  );
}
