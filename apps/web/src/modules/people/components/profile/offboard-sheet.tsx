"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CircleCheck, UserX } from "lucide-react";
import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import type { OffboardResult, PersonAccount } from "@big-brain/types";
import { Alert, Button, DateField, LoadingRegion, Note, Select, SkeletonItem, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { Sheet, SheetActions } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { answeredCount, buildOffboardInput, emptyChoices, type OffboardChoices } from "../../lib/offboard-plan";
import { shortName } from "../../lib/labels";
import { CardsSection, FundCallsSection, LeadershipSection, MeetingsSection, NotesSection, RequestsSection } from "./offboard-sections";

export interface OffboardSheetProps {
  open: boolean;
  person: PersonAccount;
  onClose: () => void;
  /** Called once the sheet is closed after an offboarding went through, so the page can reload. */
  onDone: () => void;
}

/** Superadmin: what the person holds, what to do with each thing, and when to deactivate. Every item can be skipped. */
export function OffboardSheet({ open, person, onClose, onDone }: OffboardSheetProps) {
  const [result, setResult] = useState<OffboardResult | null>(null);
  const close = () => {
    onClose();
    if (result) onDone();
    setResult(null);
  };
  return (
    <Sheet open={open} onClose={close} title={`Offboard ${person.name}`} className="max-w-[560px]!">
      {open ? result ? <Done result={result} first={shortName(person.name)} onClose={close} /> : <Form person={person} onClose={close} onDone={setResult} /> : null}
    </Sheet>
  );
}

function Done({ result, first, onClose }: { result: OffboardResult; first: string; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-4 p-4">
      <Alert tone="success" icon={CircleCheck} title={result.deactivatedNow ? `${first} was deactivated` : `${first} will be deactivated on ${formatDayKey(result.scheduledFor ?? "")}`}>
        {result.deactivatedNow ? "Signed out everywhere. Their work stays." : "They are signed out at 18:00 Dhaka time that day. You can cancel it from their page."}
      </Alert>
      <Summary title="Handed over" lines={result.handedOver} empty="Nothing was handed over." />
      <Summary title="Skipped" lines={result.skipped} empty="Nothing was skipped." />
      <SheetActions>
        <div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </SheetActions>
    </div>
  );
}

function Summary({ title, lines, empty }: { title: string; lines: string[]; empty: string }) {
  return (
    <section className="flex flex-col gap-1.5" aria-label={title}>
      <h3 className="bb-label m-0">{title}</h3>
      {lines.length === 0 ? (
        <Note>{empty}</Note>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {lines.map((line) => (
            <li key={line} className="type-ui text-text">
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Form({ person, onClose, onDone }: { person: PersonAccount; onClose: () => void; onDone: (r: OffboardResult) => void }) {
  const first = shortName(person.name);
  const formId = useId();
  const held = useResource(() => api.people.offboarding(person.id), [person.id]);
  const everyone = useResource(() => api.people.list(), []);
  const [choices, setChoices] = useState<OffboardChoices>(emptyChoices);
  const [when, setWhen] = useState<"now" | "day">("now");
  const [day, setDay] = useState("");
  const today = dhakaDayKey(Date.now());
  const [submit, submitting] = useAction((input: ReturnType<typeof buildOffboardInput>) => api.people.offboard(person.id, input));

  useEffect(() => setChoices(emptyChoices()), [person.id]);

  const set = (section: "cards" | "leads" | "meetings" | "requests" | "fundCalls", key: string, value: string) =>
    setChoices((c) => ({ ...c, [section]: { ...c[section], [key]: value } }));

  const people = useMemo(() => (everyone.status === "ready" ? everyone.data.filter((p) => p.status === "active") : []), [everyone]);
  const dayProblem = when === "day" && (!day ? "Pick the last working day." : day < today ? "Pick today or a later day." : undefined);

  if (held.status === "loading") {
    return (
      <LoadingRegion label="Loading what they hold" className="flex flex-col gap-4 p-4">
        <SkeletonText lines={["40%"]} />
        <SkeletonItem />
        <SkeletonItem />
        <SkeletonItem />
      </LoadingRegion>
    );
  }
  if (held.status === "error") return <PageError error={held.error} onRetry={held.reload} title="Could not load what they hold" />;

  const data = held.data;
  const input = buildOffboardInput(data, { ...choices, deactivateOn: when === "day" && day ? day : null });
  const answered = answeredCount(input);
  const shared = { held: data, choices, everyone: people, set };
  const nothing = data.cards.length + data.leadership.length + data.meetings.length + data.requests.length + data.fundCalls.length === 0;

  const run = async () => {
    if (dayProblem) return;
    const done = await submit(input);
    if (done) onDone(done);
  };

  return (
    <form
      id={formId}
      noValidate
      className="flex flex-col gap-6 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
    >
      <p className="bb-muted type-ui m-0">
        Choose what happens to what {first} holds. Anything you leave as it is stays as it is, and the summary lists it afterwards.
      </p>
      {nothing ? (
        <Alert tone="info" title="Nothing to hand over">
          {first} has no open cards, projects, meetings, requests or fund calls.
        </Alert>
      ) : null}
      <CardsSection {...shared} />
      <LeadershipSection {...shared} />
      <MeetingsSection {...shared} />
      <RequestsSection {...shared} />
      <FundCallsSection {...shared} />
      <NotesSection held={data} />
      <section className="flex flex-col gap-3" aria-label="When">
        <h3 className="bb-label m-0">When</h3>
        <Select
          label="Deactivate"
          value={when}
          onChange={(e) => setWhen(e.currentTarget.value as "now" | "day")}
          options={[
            { value: "now", label: "Now" },
            { value: "day", label: "On their last working day, at 18:00" },
          ]}
        />
        {when === "day" ? <DateField label="Last working day (Dhaka)" value={day} onValueChange={setDay} min={today} quickPicks error={dayProblem && day ? dayProblem : undefined} /> : null}
      </section>
      {submitting.error ? (
        <Alert tone="danger" title="Could not offboard" urgent>
          {submitting.error.message}
        </Alert>
      ) : null}
      {/* In Standard this row moves to the sheet's bottom bar, outside the form: the submit button names it with form=. */}
      <SheetActions>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-4">
          <span className="bb-muted type-meta">{answered === 0 ? "Nothing handed over" : `${answered} ${answered === 1 ? "item" : "items"} to hand over`}</span>
          <span className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="danger" type="submit" form={formId} icon={UserX} busy={submitting.busy} busyLabel="Offboarding..." disabled={Boolean(dayProblem)}>
              Offboard {first}
            </Button>
          </span>
        </div>
      </SheetActions>
    </form>
  );
}
