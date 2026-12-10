"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Calendar, Download, FileText, Image, List, ListChecks, Pencil, Users, Video, X } from "lucide-react";
import type { Meeting, MeetingActionItem, PersonRef } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { dhakaDayKey, formatDateTime } from "@big-brain/shared";
import { Alert, Button, LoadingRegion, Note, Panel, Skeleton, SkeletonText, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { ActionItems } from "../components/action-items";
import { CancelDialog } from "../components/cancel-dialog";
import { InviteeList, peopleSummary } from "../components/invitee-list";
import { MeetingFormSheet } from "../components/meeting-form-sheet";
import { PosterPanel } from "../components/poster-panel";
import { roomIdFromLink } from "@/modules/voice/lib/room-link";
import { NotesEditor } from "../components/notes-editor";
import { CancelledTag, RepeatLabel, TimingTag } from "../components/meeting-tags";
import { useNow } from "../components/use-debounced";
import { buildIcs, icsFileName } from "../lib/ics";
import { startsSoonLabel } from "../lib/time";
import { MeetingAgenda, MeetingDetails, agendaItems } from "../components/meeting-details";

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

  const setItems = useCallback(
    (update: (items: MeetingActionItem[]) => MeetingActionItem[]) =>
      setMeeting((m) => {
        const actionItems = update(m.actionItems);
        return { ...m, actionItems, openActionItems: actionItems.filter((a) => !a.done).length };
      }),
    [setMeeting],
  );

  const assignable: PersonRef[] = [meeting.organizer, ...meeting.invitees.map((i) => i.person)];
  const agenda = agendaItems(meeting.agenda);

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
        // The date and time are in the Details card; the header keeps the status only.
        description={
          cancelled || ended || meeting.series || startsSoonLabel(meeting.start, meeting.end, now) ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {cancelled ? <CancelledTag /> : ended ? <StatusTag status="done">Ended</StatusTag> : <TimingTag meeting={meeting} now={now} />}
              <RepeatLabel series={meeting.series} />
            </span>
          ) : undefined
        }
        actions={actions}
      />

      {cancelled && (
        <Alert tone="danger" title="This meeting was cancelled" titleAs="h2" className="mb-6">
          {meeting.cancelledAt ? `Cancelled ${formatDateTime(meeting.cancelledAt)}. ` : ""}
          {meeting.cancelReason ? `Reason: ${meeting.cancelReason}` : "No reason was given."}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <Panel title="Details" headingLevel={2} icon={Calendar}>
            <MeetingDetails meeting={meeting} />
          </Panel>

          <Panel title="Agenda" headingLevel={2} icon={List} meta={agenda.length > 1 ? `${agenda.length} points` : undefined}>
            {agenda.length > 0 ? (
              <MeetingAgenda items={agenda} />
            ) : (
              <Note size="ui">No agenda yet.{permissions.canEdit ? " Add one with Edit meeting." : ""}</Note>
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

          {permissions.canEditNotes && roomIdFromLink(meeting.link) ? (
            <Panel title="Waiting-room poster" headingLevel={2} icon={Image}>
              <PosterPanel meetingId={meeting.id} title={meeting.title} start={meeting.start} />
            </Panel>
          ) : null}

          <Panel
            title="Action items"
            headingLevel={2}
            icon={ListChecks}
            meta={meeting.actionItems.length > 0 ? `${meeting.openActionItems} open of ${meeting.actionItems.length}` : undefined}
          >
            <ActionItems
              meetingId={meeting.id}
              items={meeting.actionItems}
              onChange={setItems}
              people={assignable}
              canManage={permissions.canManageActionItems}
              canMakeCards={permissions.canMakeCards}
              viewerId={viewer.id}
            />
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6 self-start lg:col-start-2 lg:row-start-1">
          <Panel title="People" headingLevel={2} icon={Users} meta={peopleSummary(meeting)}>
            <InviteeList meeting={meeting} onMeetingChange={(m) => setMeeting(m)} />
          </Panel>

          {!meeting.isInvited && (
            <p className="bb-muted m-0 type-meta">
              You can see this meeting because {meeting.project ? `you are in ${meeting.project.name}` : "of your access level"}. The organiser writes the notes and action items.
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
        onCancelled={(updated, scope) => {
          setCancelling(false);
          setMeeting(updated);
          toast({
            title: scope === "following" ? "Meetings cancelled" : "Meeting cancelled",
            description: "Invitees are told by email and a message from you.",
          });
        }}
      />
    </>
  );
}
