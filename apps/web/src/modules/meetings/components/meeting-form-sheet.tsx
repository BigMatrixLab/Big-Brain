"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Globe, Link as LinkIcon, MapPin, TriangleAlert } from "lucide-react";
import type { Meeting, MeetingConflict, MeetingPlanningOptions, MeetingScope, PersonRef } from "@big-brain/types";
import { dhakaDayKey, displayIsDhaka, formatShortDate, timeZoneLabel } from "@big-brain/shared";
import { Alert, Button, Checkbox, DateField, DurationField, Note, Radio, RadioGroup, Select, TextArea, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { LeaveWarning } from "@/shared/leave/leave-warning";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { useViewer } from "@/shared/session/viewer";
import { ProjectVoiceButton } from "@/modules/voice/components/project-voice-button";
import { Sheet } from "@/shell/sheet";
import {
  AGENDA_LIMIT,
  TITLE_MAX,
  apiFieldErrors,
  draftFromMeeting,
  draftTimes,
  draftToInput,
  emptyDraft,
  validateDraft,
  validateField,
  type DraftErrors,
  type DraftField,
  type MeetingDraft,
} from "../lib/form";
import { describeRecurrence, type RepeatDraft } from "../lib/recurrence";
import { endAfter, formatTimeRange, minutesBetween } from "../lib/time";
import { FIELD_IDS } from "./form-field-ids";
import { PeoplePicker } from "./people-picker";
import { RepeatFields } from "./repeat-fields";
import { useDebounced } from "./use-debounced";

export interface MeetingFormSheetProps {
  open: boolean;
  onClose: () => void;
  options: MeetingPlanningOptions;
  /** Edit this meeting. Without it the sheet creates a new one. */
  meeting?: Meeting;
  /** Preselects a project for a new meeting. */
  projectId?: string;
  /** Preselects invitees for a new meeting (for example a channel's members). */
  inviteeIds?: string[];
  /** A calm line shown above the form, for example why nobody was preselected. */
  notice?: string;
  onSaved: (meeting: Meeting) => void;
}

/** The "New meeting" and "Edit meeting" sheet. Mounted only while open, so each opening starts fresh. */
export function MeetingFormSheet(props: MeetingFormSheetProps) {
  if (!props.open) return null;
  return <MeetingForm {...props} />;
}

function MeetingForm({ onClose, options, meeting, projectId, inviteeIds, notice, onSaved }: MeetingFormSheetProps) {
  const { viewer } = useViewer();
  const editing = Boolean(meeting);
  const creatable = options.projects.filter((p) => p.canCreate);
  const projectRequired = !options.canCreateWithoutProject;
  const [draft, setDraft] = useState<MeetingDraft>(() => {
    if (meeting) return draftFromMeeting(meeting);
    const only = projectRequired && creatable.length === 1 ? creatable[0]?.id : undefined;
    return { ...emptyDraft(Date.now(), projectId ?? only ?? ""), inviteeIds: inviteeIds ?? [] };
  });
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // The form asks for a length; the end time is the start plus it.
  const [length, setLength] = useState(() => {
    const m = minutesBetween(draft.startTime, draft.endTime);
    return m && m > 0 ? m : 60;
  });
  const [scope, setScope] = useState<MeetingScope>("this");
  const series = meeting?.series ?? null;
  const repeatEditable = !series || scope === "following";

  const rules = useMemo(
    () => ({ now: Date.now(), projectRequired: projectRequired && !editing, originalStart: meeting?.start, repeatEditable }),
    [projectRequired, editing, meeting?.start, repeatEditable],
  );
  const project = options.projects.find((p) => p.id === draft.projectId);
  const organizerId = meeting?.organizer.id ?? viewer.id;

  const candidates: PersonRef[] = useMemo(() => {
    const known = new Map(options.people.map((p) => [p.id, p]));
    // Keep people already invited even if they are no longer listed.
    for (const invitee of meeting?.invitees ?? []) if (!known.has(invitee.person.id)) known.set(invitee.person.id, invitee.person);
    // Project meetings invite the project's members; company-wide meetings anyone active.
    return [...known.values()].filter(
      (p) => p.id !== organizerId && (!project || project.memberIds.includes(p.id) || draft.inviteeIds.includes(p.id)),
    );
  }, [options.people, meeting?.invitees, organizerId, project, draft.inviteeIds]);

  const set = <K extends keyof MeetingDraft>(key: K, value: MeetingDraft[K]) => {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      // Moving the start keeps the length.
      if (key === "startTime") next.endTime = endAfter(value as string, length);
      if (key === "projectId") {
        const nextProject = options.projects.find((p) => p.id === value);
        if (nextProject) next.inviteeIds = current.inviteeIds.filter((id) => nextProject.memberIds.includes(id));
        if (!value) next.postToChannel = false;
      }
      return next;
    });
    // Clear an error as soon as it is fixed.
    const field = key as DraftField;
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const setRepeat = (patch: Partial<RepeatDraft>) => {
    setDraft((current) => ({ ...current, repeat: { ...current.repeat, ...patch } }));
    if (patch.repeat !== undefined || patch.ends !== undefined) setErrors((current) => ({ ...current, repeatEnds: undefined }));
  };

  const checkField = (field: DraftField, value = draft) => {
    const message = validateField(field, value, rules);
    setErrors((current) => ({ ...current, [field]: message }));
  };

  // Recheck fields that show an error while the person fixes them.
  useEffect(() => {
    setErrors((current) => {
      let changed = false;
      const next: DraftErrors = { ...current };
      for (const field of Object.keys(current) as DraftField[]) {
        if (!current[field]) continue;
        const message = validateField(field, draft, rules);
        if (message !== current[field]) {
          next[field] = message;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [draft, rules]);

  // Who is busy at that time, checked a moment after the time or invitees change.
  const times = draftTimes(draft);
  const busyKey = useDebounced(times && draft.inviteeIds.length > 0 ? JSON.stringify({ ...times, ids: draft.inviteeIds }) : "", 400);
  const busy = useResource<MeetingConflict[]>(() => {
    if (!busyKey) return Promise.resolve([]);
    const query = JSON.parse(busyKey) as { start: string; end: string; ids: string[] };
    return api.meetings.busy({ personIds: query.ids, start: query.start, end: query.end, excludeMeetingId: meeting?.id });
  }, [busyKey, meeting?.id]);

  const [save, saving] = useAction(async (input: MeetingDraft) =>
    meeting
      ? api.meetings.update(meeting.id, draftToInput(input, repeatEditable), series ? scope : "this")
      : api.meetings.create(draftToInput(input)),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const found = validateDraft(draft, rules);
    setErrors(found);
    const first = (Object.keys(FIELD_IDS) as DraftField[]).find((f) => found[f]);
    if (first) {
      focusField(first);
      return;
    }
    const saved = await save(draft);
    if (saved) onSaved(saved);
  };

  useEffect(() => {
    const error = saving.error;
    if (!error) return;
    const fields = apiFieldErrors(error.details.fields as Record<string, string> | undefined);
    if (error.code === "invalid_input" && Object.keys(fields).length > 0) {
      setErrors((current) => ({ ...current, ...fields }));
      const first = (Object.keys(FIELD_IDS) as DraftField[]).find((f) => fields[f]);
      if (first) focusField(first);
    } else {
      setFormError(error.message);
    }
  }, [saving.error]);

  const today = dhakaDayKey(Date.now());
  // The form is in Dhaka time. Somebody reading times in another zone also sees what it is for them; in Dhaka there is nothing to add.
  const yourTime = times && !displayIsDhaka(times.start) ? { zone: timeZoneLabel(times.start), day: formatShortDate(times.start), range: formatTimeRange(times.start, times.end) } : null;
  const projectOptions = [
    ...(options.canCreateWithoutProject || (editing && !meeting?.project) ? [{ value: "", label: "No project (company-wide)" }] : []),
    ...(editing && meeting?.project && !creatable.some((p) => p.id === meeting.project?.id)
      ? [{ value: meeting.project.id, label: meeting.project.name }]
      : []),
    ...creatable.map((p) => ({ value: p.id, label: p.name })),
  ];
  const conflicts = busy.status === "ready" && busyKey ? busy.data : [];
  // Warn about invitees on leave that day, or deactivated. A warning only: saving still works.
  const invited = useMemo(() => draft.inviteeIds.flatMap((id) => candidates.filter((p) => p.id === id)), [draft.inviteeIds, candidates]);
  const leaveWarnings = useLeaveWarnings({ people: invited, day: /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : null });

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? "Edit meeting" : "New meeting"}
      className="sm:max-w-[520px]"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="meeting-form" variant="solid" busy={saving.busy} busyLabel={editing ? "Saving..." : "Creating..."}>
            {editing ? "Save changes" : "Create meeting"}
          </Button>
        </div>
      }
    >
      <form id="meeting-form" noValidate onSubmit={submit} className="flex flex-col gap-5 px-4 py-4">
        {formError && (
          <Alert tone="danger" title={editing ? "Could not save the meeting" : "Could not create the meeting"} urgent>
            {formError}
          </Alert>
        )}

        {notice && !editing && <Alert tone="info" title={notice} />}

        {series && (
          <RadioGroup legend="Change which meetings?" value={scope} onValueChange={(v) => setScope(v === "following" ? "following" : "this")}>
            <Radio value="this" label="This meeting only" />
            <Radio value="following" label="This and following meetings" />
          </RadioGroup>
        )}

        <TextField
          id={FIELD_IDS.title}
          label="Title"
          value={draft.title}
          maxLength={TITLE_MAX}
          placeholder="Scriptor weekly sync"
          error={errors.title}
          onValueChange={(v) => set("title", v)}
          onBlur={() => checkField("title")}
          data-autofocus
        />

        <Select
          id={FIELD_IDS.projectId}
          label="Project"
          optional={!projectRequired}
          placeholder={projectRequired && !editing ? "Choose a project" : undefined}
          hint={editing ? "The project cannot change after the meeting is created." : project ? undefined : projectRequired ? "You can call meetings for projects you lead." : "Leave empty for a company-wide meeting."}
          options={projectOptions}
          value={draft.projectId}
          disabled={editing}
          error={errors.projectId}
          onChange={(e) => set("projectId", e.target.value)}
          onBlur={() => checkField("projectId")}
        />

        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="bb-label mb-2 p-0">When (Dhaka time)</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <DateField
              id={FIELD_IDS.date}
              className="col-span-2 sm:col-span-1"
              label="Date"
              value={draft.date}
              min={editing ? undefined : today}
              error={errors.date}
              onValueChange={(v) => set("date", v)}
              onBlur={() => checkField("date")}
            />
            <DateField
              id={FIELD_IDS.startTime}
              type="time"
              label="Start"
              value={draft.startTime}
              error={errors.startTime}
              onValueChange={(v) => set("startTime", v)}
              onBlur={() => checkField("startTime")}
            />
            <DurationField
              id={FIELD_IDS.endTime}
              label="Duration"
              value={length}
              error={errors.endTime}
              hint={
                draft.endTime ? (
                  // A small readout under the field: "Ends" as a label, the time as the value.
                  <span className="bb-endsat">
                    <span className="bb-endsat__label">Ends</span>
                    <b className="bb-endsat__time">{clockTime(draft.endTime)}</b>
                  </span>
                ) : undefined
              }
              hintIcon={null}
              onValueChange={(minutes) => {
                setLength(minutes);
                set("endTime", endAfter(draft.startTime, minutes));
              }}
              onBlur={() => checkField("endTime")}
            />
          </div>
          {yourTime ? (
            <Note size="ui" icon={Globe}>
              Your time ({yourTime.zone}): {yourTime.day}, {yourTime.range}
            </Note>
          ) : null}
        </fieldset>

        {repeatEditable ? (
          <RepeatFields draft={draft} errors={errors} onChange={setRepeat} onCheck={checkField} />
        ) : series ? (
          <p className="bb-muted m-0 type-meta">
            Repeats: {describeRecurrence(series.recurrence, series.start)}. Choose &quot;This and following meetings&quot; to change how it repeats.
          </p>
        ) : null}

        <RadioGroup legend="Where" orientation="horizontal" value={draft.kind} onValueChange={(v) => set("kind", v === "in-person" ? "in-person" : "online")}>
          <Radio value="online" label="Online" />
          <Radio value="in-person" label="In person" />
        </RadioGroup>

        {draft.kind === "online" ? (
          <TextField
            id={FIELD_IDS.link}
            type="url"
            inputMode="url"
            icon={LinkIcon}
            label="Meeting link"
            placeholder="https://meet.google.com/abc-defg-hij"
            value={draft.link}
            error={errors.link}
            onValueChange={(v) => set("link", v)}
            onBlur={() => checkField("link")}
            hint={
              draft.projectId ? <ProjectVoiceButton projectId={draft.projectId} onPick={(link) => set("link", link)} /> : undefined
            }
          />
        ) : (
          <TextField
            id={FIELD_IDS.place}
            icon={MapPin}
            label="Place"
            placeholder="Lab meeting room"
            value={draft.place}
            error={errors.place}
            onValueChange={(v) => set("place", v)}
            onBlur={() => checkField("place")}
          />
        )}

        <PeoplePicker
          id={FIELD_IDS.inviteeIds}
          candidates={candidates}
          value={draft.inviteeIds}
          onChange={(ids) => set("inviteeIds", ids)}
          onBlur={() => checkField("inviteeIds")}
          error={errors.inviteeIds}
          everyone={project ? { label: `Invite everyone in ${project.name}`, ids: project.memberIds.filter((id) => id !== organizerId) } : undefined}
        />

        {conflicts.length > 0 && <ConflictAlert conflicts={conflicts} editing={editing} />}

        <TextArea
          id={FIELD_IDS.agenda}
          label="Agenda"
          optional
          placeholder={"Status of the PDF export fix\nAny blockers"}
          limit={AGENDA_LIMIT}
          rows={3}
          maxRows={8}
          value={draft.agenda}
          error={errors.agenda}
          onValueChange={(v) => set("agenda", v)}
        />

        {project && (
          <Checkbox
            label={`Also post it in the ${project.name} channel`}
            hint="Invitees always get an email and a message from you."
            checked={draft.postToChannel}
            onCheckedChange={(checked) => set("postToChannel", checked)}
          />
        )}
        {editing && <Note>Invitees are told about the change by email and a message from you.</Note>}
        <LeaveWarning lines={leaveWarnings.lines} />
      </form>
    </Sheet>
  );
}

/** "4:00 PM" for "16:00". */
function clockTime(time: string): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

function focusField(field: DraftField) {
  const el = document.getElementById(FIELD_IDS[field]);
  const target = el instanceof HTMLFieldSetElement ? el.querySelector<HTMLElement>("input:not([disabled]), button") : el;
  target?.focus();
}

/** Invitees who already have a meeting then. Titles show only when the viewer may see that meeting. */
function ConflictAlert({ conflicts, editing }: { conflicts: MeetingConflict[]; editing: boolean }) {
  const people = new Set(conflicts.map((c) => c.person.id)).size;
  return (
    <Alert tone="attention" icon={TriangleAlert} title={people === 1 ? "1 person is busy then" : `${people} people are busy then`} titleAs="h3">
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {conflicts.map((c) => (
          <li key={`${c.person.id}-${c.start}`}>
            <span className="font-semibold">{c.person.name}</span>: {c.title ?? "another meeting"}, {formatTimeRange(c.start, c.end)}
          </li>
        ))}
      </ul>
      <p className="m-0 mt-1">You can still {editing ? "save" : "create"} it, or pick another time.</p>
    </Alert>
  );
}
