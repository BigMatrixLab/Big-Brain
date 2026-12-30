"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, CalendarCheck, FolderKanban, MessageSquare, Pencil, Phone, ShieldCheck, User } from "lucide-react";
import type { PersonProfile } from "@big-brain/types";
import { formatDate, formatDayKey } from "@big-brain/shared";
import { Avatar, Button, Panel, RoleBadge, RoleName, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { AccountStatusTag, EntityList, LevelLabel } from "../person-badges";
import { EditProfileModal } from "./edit-profile-modal";

export interface OverviewTabProps {
  profile: PersonProfile;
  onChanged: () => void;
  onOpenTab: (tab: string) => void;
}

/** Overview: who they are, how to reach them, and the Superadmin's Edit profile. */
export function OverviewTab({ profile, onChanged, onOpenTab }: OverviewTabProps) {
  const { person, isSelf, onLeaveUntil, projectCount } = profile;
  const { can, reload: reloadViewer } = useViewer();
  const router = useRouter();
  const { startCall } = useVoice();
  const [editing, setEditing] = useState(false);
  const [open, opening] = useAction(() => api.chat.startDm([person.id]));
  const [call, calling] = useAction(async () => {
    const dm = await api.chat.startDm([person.id]);
    router.push(routes.voice(dm.id));
    await startCall(dm.id, false);
  });
  const joinedLabel = person.status === "invited" ? "Invited" : "Joined";

  const message = async () => {
    const dm = await open();
    if (dm) router.push(routes.chat(dm.id));
  };

  const hasActions = (!isSelf && person.status === "active") || can("superadmin");
  const actionButtons = hasActions ? (
    <>
      {!isSelf && person.status === "active" ? (
        <>
          <Button size="sm" variant="solid" icon={MessageSquare} busy={opening.busy} busyLabel="Opening..." onClick={() => void message()}>
            Message
          </Button>
          <Button size="sm" variant="secondary" icon={Phone} busy={calling.busy} busyLabel="Calling..." onClick={() => void call()}>
            Call
          </Button>
        </>
      ) : null}
      {can("superadmin") ? (
        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
          Edit profile
        </Button>
      ) : null}
    </>
  ) : null;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
        <Panel
          title="Profile"
          icon={User}
          actions={actionButtons ? <span className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-2">{actionButtons}</span> : undefined}
        >
          <div className="bb-profile">
            <span className="bb-profile__photo">
              <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="lg" />
            </span>
            <div className="bb-profile__main">
              <div className="flex min-w-0 flex-col gap-1.5">
                <RoleName name={person.name} color={person.role.color} className="bb-profile__name" />
                <span className="flex flex-wrap items-center gap-1.5">
                  <RoleBadge role={person.role} level={person.level} />
                  <AccountStatusTag status={person.status} onPanel />
                  {onLeaveUntil ? (
                    <StatusTag tone="signal" icon={CalendarCheck} onPanel>
                      On leave until {formatDayKey(onLeaveUntil)}
                    </StatusTag>
                  ) : null}
                  {person.title && person.title !== person.role.name ? <MetaChip>{person.title}</MetaChip> : null}
                </span>
              </div>
              {actionButtons ? <div className="flex flex-wrap items-center justify-center gap-2 sm:hidden">{actionButtons}</div> : null}
              <dl className="bb-profile__facts">
                <div>
                  <dt>
                    <AtSign className="bb-ico" aria-hidden />
                    Email
                  </dt>
                  <dd>
                    <a className="bb-link" href={`mailto:${person.email}`}>
                      {person.email}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt>
                    <User className="bb-ico" aria-hidden />
                    Phone
                  </dt>
                  <dd>{person.phone ?? <span className="text-text-muted">Not added</span>}</dd>
                </div>
                <div>
                  <dt>
                    <CalendarCheck className="bb-ico" aria-hidden />
                    {joinedLabel}
                  </dt>
                  <dd>{formatDate(person.joinedAt)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </Panel>
        {calling.error || opening.error ? (
          <p role="alert" className="m-0 type-ui text-danger">
            {(calling.error ?? opening.error)?.message}
          </p>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Role and access" icon={ShieldCheck}>
          <dl className="bb-logfacts bb-logfacts--two">
            <div>
              <dt>Role</dt>
              <dd>
                <RoleBadge role={person.role} level={person.level} />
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
            <div>
              <dt>Projects</dt>
              <dd>
                {profile.tabs.includes("work") ? (
                  <button type="button" className="bb-link inline-flex items-center gap-1 border-0 bg-transparent p-0" onClick={() => onOpenTab("work")}>
                    <FolderKanban className="bb-ico" aria-hidden />
                    {projectCount} active
                  </button>
                ) : (
                  `${projectCount} active`
                )}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      {can("superadmin") ? (
        <EditProfileModal
          open={editing}
          person={person}
          onClose={() => setEditing(false)}
          onSaved={() => {
            onChanged();
            if (isSelf) reloadViewer();
          }}
        />
      ) : null}
    </div>
  );
}
