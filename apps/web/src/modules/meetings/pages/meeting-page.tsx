"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Calendar, Download, ExternalLink, FileText, FolderKanban, List, ListChecks, MapPin, Pencil, Users, Video, X } from "lucide-react";
import type { Meeting, MeetingActionItem, MeetingResponse, PersonRef } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { dhakaDayKey, formatDate, formatDateTime } from "@big-brain/shared";
import { Alert, Avatar, Button, LoadingRegion, Panel, RoleName, Skeleton, SkeletonText, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { ActionItems } from "../components/action-items";
import { CancelDialog } from "../components/cancel-dialog";
import { InviteeList, responseSummary } from "../components/invitee-list";
import { MeetingFormSheet } from "../components/meeting-form-sheet";
import { NotesEditor } from "../components/notes-editor";
import { CancelledTag, QuickResponse, ResponseTag, TimingTag } from "../components/response-tag";
import { useNow } from "../components/use-debounced";
import { useRespond } from "../components/use-respond";
import { buildIcs, icsFileName } from "../lib/ics";
import { formatDuration, formatTimeRange } from "../lib/time";

const MISSING_ID = new ApiError("not_found", "This link has no meeting in it. Open the meeting from your list.", 404);

/** Meeting detail (`/meetings/view?id=`): time, place, people, agenda, notes and action items. */
export default function MeetingPage() {
  const id = useSearchParams().get("id") ?? "";
  const meeting = useResource(() => (id ? api.meetings.get(id) : Promise.reject(MISSING_ID)), [id]);

  if (meeting.status === "loading") return <MeetingSkeleton />;
  if (meeting.status === "error") {
    return (
      <>
        <PageHeader title="Meeting" breadcrumbs={[{ label: "Meetings", href: routes.meetings }]} />
        <PageError error={meeting.error} onRetry={meeting.reload} title={meeting.error.code === "not_found" ? "We could not find that meeting" : "Could not load this meeting"} />
      </>
    );
  }
  return <MeetingView meeting={meeting.data} setMeeting={meeting.setData} />;
}

function MeetingSkeleton() {
  return (
    <LoadingRegion label="Loading meeting" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton width={280} height={28} />
        <Skeleton width="40%" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <Skeleton shape="block" height={140} />
          <Skeleton shape="block" height={220} />
        </div>
        <div className="flex flex-col gap-6">
          <Skeleton shape="block" height={96} />
          <div className="rounded-card border border-separator bg-surface p-4">
            <SkeletonText lines={["60%", "80%", "70%", "50%"]} />
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

type SetMeeting = (update: Meeting | ((current: Meeting) => Meeting)) => void;

function MeetingView({ meeting, setMeeting }: { meeting: Meeting; setMeeting: SetMeeting }) {
  const { toast } = useToast();
  const { viewer } = useViewer();
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const options = useResource(() => (meeting.permissions.canEdit ? api.meetings.options() : Promise.resolve(null)), [meeting.permissions.canEdit]);

  const cancelled = meeting.status === "cancelled";
  const ended = Date.parse(meeting.end) <= now;
  const joinable = !cancelled && !ended && meeting.kind === "online" && meeting.link;
  const { permissions } = meeting;
  const showAnswer = meeting.isInvited && !meeting.isOrganizer;

  const applyResponse = useCallback(
    (_id: string, response: MeetingResponse | null) =>
      setMeeting((m) => ({
        ...m,
        myResponse: response,
        invitees: m.invitees.map((i) => (i.person.id === viewer.id ? { ...i, response } : i)),
      })),
    [setMeeting, viewer.id],
  );
  const { respond, busyId } = useRespond(applyResponse);

  const setItems = useCallback(
    (update: (items: MeetingActionItem[]) => MeetingActionItem[]) =>
      setMeeting((m) => {
        const actionItems = update(m.actionItems);
        return { ...m, actionItems, openActionItems: actionItems.filter((a) => !a.done).length };
      }),
    [setMeeting],
  );

  const assignable: PersonRef[] = [meeting.organizer, ...meeting.invitees.map((i) => i.person)];

  const downloadIcs = () => {
    const url = `${window.location.origin}${routes.meeting(meeting.id)}`;
    const blob = new Blob([buildIcs(meeting, { url })], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = icsFileName(meeting.title, dhakaDayKey(meeting.start));
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    toast({ title: "Calendar file downloaded", description: "Open it to add the meeting to your calendar." });
  };

  const actions = (
    <>
      {joinable && meeting.link && (
        <a className="bb-btn bb-btn--solid" href={meeting.link} target="_blank" rel="noopener noreferrer">
          <Video className="bb-ico" aria-hidden />
          Join meeting
          <span className="bb-sr"> (opens in a new tab)</span>
        </a>
      )}
      {!cancelled && !ended && (
        <Button variant="secondary" icon={Download} onClick={downloadIcs}>
          Add to calendar
        </Button>
      )}
      {permissions.canEdit && (
        <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)} disabled={options.status !== "ready"}>
          Edit meeting
        </Button>
      )}
      {permissions.canCancel && (
        <Button variant="danger" icon={X} onClick={() => setCancelling(true)}>
          Cancel meeting
        </Button>
      )}
    </>
  );

  return (
    <>
      <PageHeader
        title={meeting.title}
        breadcrumbs={[{ label: "Meetings", href: routes.meetings }]}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {formatDate(meeting.start)}, {formatTimeRange(meeting.start, meeting.end)} ({formatDuration(meeting.start, meeting.end)})
            </span>
            {cancelled ? <CancelledTag /> : ended ? <StatusTag status="done">Ended</StatusTag> : <TimingTag meeting={meeting} now={now} />}
          </span>
        }
        actions={actions}
      />

      {cancelled && (
        <Alert tone="danger" title="This meeting was cancelled" titleAs="h2" className="mb-6">
          {meeting.cancelledAt ? `Cancelled ${formatDateTime(meeting.cancelledAt)}. ` : ""}
          {meeting.cancelReason ? `Reason: ${meeting.cancelReason}` : "No reason was given."}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        {showAnswer && (
          <Panel title="Your answer" headingLevel={2} icon={Calendar} className="self-start lg:col-start-2 lg:row-start-1">
            {permissions.canRespond ? (
              <div className="flex flex-col gap-3">
                <p className="m-0 flex items-center gap-2 type-ui">
                  <span className="bb-muted">Now:</span>
                  <ResponseTag response={meeting.myResponse} onPanel />
                </p>
                <QuickResponse
                  size="md"
                  value={meeting.myResponse}
                  title={meeting.title}
                  busy={busyId === meeting.id}
                  onChange={(response) => void respond(meeting, response)}
                />
                <p className="bb-muted m-0 type-meta">The organiser sees your answer. You can change it until the meeting ends.</p>
              </div>
            ) : (
              <p className="m-0 flex items-center gap-2 type-ui">
                <span className="bb-muted">You answered</span>
                <ResponseTag response={meeting.myResponse} onPanel />
              </p>
            )}
          </Panel>
        )}

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Panel title="Details" headingLevel={2} icon={Calendar}>
            <dl className="bb-kv m-0 type-ui">
              <dt>
                <Calendar className="bb-ico" aria-hidden />
                When
              </dt>
              <dd>
                {formatDate(meeting.start)}, {formatTimeRange(meeting.start, meeting.end)} Dhaka time
              </dd>
              <dt>
                {meeting.kind === "online" ? <Video className="bb-ico" aria-hidden /> : <MapPin className="bb-ico" aria-hidden />}
                Where
              </dt>
              <dd className="min-w-0 break-words">
                {meeting.kind === "online" ? (
                  meeting.link ? (
                    <a href={meeting.link} className="bb-link inline-flex max-w-full items-center gap-1" target="_blank" rel="noopener noreferrer">
                      <span className="truncate">{meeting.link.replace(/^https:\/\//, "")}</span>
                      <ExternalLink className="bb-ico shrink-0" aria-hidden />
                      <span className="bb-sr"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    "Online"
                  )
                ) : (
                  meeting.place
                )}
              </dd>
              <dt>
                <FolderKanban className="bb-ico" aria-hidden />
                Project
              </dt>
              <dd>
                {meeting.project ? (
                  <Link className="bb-link" href={routes.project(meeting.project.id)}>
                    {meeting.project.name}
                  </Link>
                ) : (
                  "Company-wide"
                )}
              </dd>
              <dt>
                <Users className="bb-ico" aria-hidden />
                Organiser
              </dt>
              <dd className="flex min-w-0 items-center gap-2">
                <Avatar name={meeting.organizer.name} color={meeting.organizer.role.color} src={meeting.organizer.avatarUrl} size="sm" />
                <RoleName name={meeting.organizer.name} color={meeting.organizer.role.color} />
                {meeting.isOrganizer && <span className="bb-muted">(you)</span>}
              </dd>
            </dl>
          </Panel>

          <Panel title="Agenda" headingLevel={2} icon={List}>
            {meeting.agenda.trim() ? (
              <p className="m-0 whitespace-pre-wrap type-body text-text">{meeting.agenda}</p>
            ) : (
              <p className="bb-muted m-0 type-ui">No agenda yet.{permissions.canEdit ? " Add one with Edit meeting." : ""}</p>
            )}
          </Panel>

          <Panel title="Notes" headingLevel={2} icon={FileText}>
            <NotesEditor
              meetingId={meeting.id}
              notes={meeting.notes}
              canEdit={permissions.canEditNotes}
              onSaved={(notes) => setMeeting((m) => ({ ...m, notes, hasNotes: notes.text.trim().length > 0 }))}
            />
          </Panel>

          <Panel
            title="Action items"
            headingLevel={2}
            icon={ListChecks}
            meta={meeting.actionItems.length > 0 ? `${meeting.openActionItems} open of ${meeting.actionItems.length}` : undefined}
          >
            <ActionItems meetingId={meeting.id} items={meeting.actionItems} onChange={setItems} people={assignable} canManage={permissions.canManageActionItems} />
          </Panel>
        </div>

        <div className={`flex min-w-0 flex-col gap-6 self-start lg:col-start-2 ${showAnswer ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1"}`}>
          <Panel title="People" headingLevel={2} icon={Users} meta={responseSummary(meeting)}>
            <InviteeList meeting={meeting} onMeetingChange={(m) => setMeeting(m)} />
          </Panel>

          {!meeting.isInvited && (
            <p className="bb-muted m-0 type-meta">
              You can see this meeting because {meeting.project ? `you are in ${meeting.project.name}` : "of your access level"}. Only invitees answer, write notes and add action items.
            </p>
          )}
        </div>
      </div>

      {editing && options.status === "ready" && options.data && (
        <MeetingFormSheet
          open
          meeting={meeting}
          options={options.data}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            setMeeting(updated);
            toast({ title: "Meeting updated", description: "Invitees are told about the change." });
          }}
        />
      )}
      <CancelDialog
        open={cancelling}
        meeting={meeting}
        onClose={() => setCancelling(false)}
        onCancelled={(updated) => {
          setCancelling(false);
          setMeeting(updated);
          toast({ title: "Meeting cancelled", description: "Invitees are told by email and message." });
        }}
      />
    </>
  );
}
