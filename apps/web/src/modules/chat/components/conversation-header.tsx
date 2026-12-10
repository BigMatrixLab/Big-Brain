"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import {
  ArrowLeft,
  Archive,
  ArchiveRestore,
  AtSign,
  Bell,
  BellOff,
  Calendar,
  Download,
  Ellipsis,
  FolderOpen,
  Hash,
  Link as LinkIcon,
  Lock,
  MessageSquare,
  Pin,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import type { ChannelDetail, ChatNotifyLevel } from "@big-brain/types";
import { Button, IconButton, Menu } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { chatHref } from "../lib/chat-view";
import { linkPreviewsOn, setLinkPreviews, subscribeLinkPreviews } from "../lib/link-preview-setting";
import { VoiceHeaderButtons } from "@/modules/voice/components/room-presence";

export type ConversationDialog = "members" | "pinned" | "files" | "export" | "archive" | "delete";

interface ConversationHeaderProps {
  detail: ChannelDetail;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onOpenDialog: (dialog: ConversationDialog) => void;
  onToggleMute: () => void;
  /** Opens the user groups dialog. */
  onManageGroups?: () => void;
  /** Chooses which messages notify the viewer here. */
  onSetNotifyLevel: (level: ChatNotifyLevel) => void;
  onToggleClutter: () => void;
  onRestore: () => void;
  /** Opens the meeting form for this channel. Undefined when the viewer may not call that meeting. */
  onScheduleMeeting?: () => void;
}

/** The conversation's title bar: name, Join meeting (project channels), voice buttons, members, pinned, mute, search and the options menu. */
export function ConversationHeader({
  detail,
  searchOpen,
  onToggleSearch,
  onOpenDialog,
  onToggleMute,
  onManageGroups,
  onSetNotifyLevel,
  onToggleClutter,
  onRestore,
  onScheduleMeeting,
}: ConversationHeaderProps) {
  const router = useRouter();
  const { can } = useViewer();
  const previewsOn = useSyncExternalStore(subscribeLinkPreviews, linkPreviewsOn, () => true);
  // Admins and Superadmins manage every project (the project page still checks).
  const canManageProjects = can("admin");

  const TitleIcon = detail.kind === "private" ? Lock : detail.kind === "dm" ? MessageSquare : Hash;
  const subtitle =
    detail.kind === "dm"
      ? detail.people.map((p) => `${p.handle} is ${p.presence}`).join(", ")
      : (detail.topic ?? `${detail.memberCount} members`);

  const levelLabel = { all: "All messages", mentions: "Mentions only", nothing: "Nothing" } as const;
  const notifyItems = (["all", "mentions", "nothing"] as const).map((level) => ({
    kind: "radio" as const,
    id: `notify-${level}`,
    label: levelLabel[level],
    description: level === "all" ? "A notification for every message here" : level === "mentions" ? "Mentions, replies in your threads and direct messages" : "No badge or push for new messages",
    checked: detail.notifyLevel === level,
    onSelect: () => onSetNotifyLevel(level),
  }));
  const NotifyIcon = detail.notifyLevel === "nothing" ? BellOff : detail.notifyLevel === "mentions" ? AtSign : Bell;

  const moreItems = [
    { id: "members", label: `Members (${detail.memberCount})`, icon: Users, onSelect: () => onOpenDialog("members") },
    { id: "pinned", label: `Pinned messages (${detail.pinnedCount})`, icon: Pin, onSelect: () => onOpenDialog("pinned") },
    { id: "files", label: "Files", description: "Images, documents and links shared here", icon: FolderOpen, onSelect: () => onOpenDialog("files") },
    { id: "export", label: "Export this channel", description: "Save what you can see as text, CSV or JSON", icon: Download, onSelect: () => onOpenDialog("export") },
    ...(onScheduleMeeting ? [{ id: "meeting", label: "Schedule a meeting", description: "With this channel's members", icon: Calendar, onSelect: onScheduleMeeting }] : []),
    ...(onManageGroups ? [{ id: "groups", label: "User groups", description: "Make a group you can @mention", icon: Users, onSelect: onManageGroups }] : []),
    { kind: "separator" as const, id: "sep" },
    {
      kind: "checkbox" as const,
      id: "previews",
      label: "Link previews",
      description: "Show the title of a link under the message, on this device",
      icon: LinkIcon,
      checked: previewsOn,
      onSelect: () => setLinkPreviews(!previewsOn),
    },
    {
      kind: "checkbox" as const,
      id: "clutter",
      label: "Clear clutter",
      description: "Hide join notices, bots, GIFs and emoji-only messages",
      icon: Sparkles,
      checked: detail.clearClutter,
      onSelect: onToggleClutter,
    },
    // A project channel archives with its project: point people who can do that (and cannot archive the channel itself) to the project's Settings.
    ...(detail.kind === "project" && detail.projectId && canManageProjects && !detail.archived && !detail.canArchive
      ? [
          { kind: "separator" as const, id: "sep-archive" },
          {
            id: "archive-project",
            label: "Archive with the project",
            description: "Opens the project's Settings",
            icon: Archive,
            onSelect: () => router.push(`${routes.project(detail.projectId as string)}&tab=settings`),
          },
        ]
      : []),
    ...(detail.canArchive
      ? [
          { kind: "separator" as const, id: "sep-archive" },
          detail.archived
            ? { id: "restore", label: "Restore channel", description: "Members can post again", icon: ArchiveRestore, onSelect: onRestore }
            : { id: "archive", label: "Archive channel", description: "Read-only; nothing is deleted", icon: Archive, danger: true, onSelect: () => onOpenDialog("archive") },
        ]
      : []),
    ...(detail.canDelete ? [{ id: "delete", label: "Delete channel", description: "Gone for everyone", icon: Trash2, danger: true, onSelect: () => onOpenDialog("delete") }] : []),
  ];

  return (
    <header className="flex min-h-14 items-center gap-1 border-b border-separator px-2 py-2 sm:gap-2 md:px-4">
      <Link
        href={chatHref(null)}
        className="bb-btn bb-btn--icon bb-btn--ghost md:hidden"
        aria-label="Back to conversations"
        title="Back to conversations"
      >
        <ArrowLeft className="bb-ico" aria-hidden />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 id="chat-conversation-title" className="bb-section m-0 flex min-w-0 items-center gap-1.5 text-[15px]">
          <TitleIcon className="bb-ico shrink-0 text-text-muted" aria-hidden />
          <span className="truncate">{detail.name}</span>
          {detail.kind === "private" && <span className="bb-sr">, private channel</span>}
          {detail.archived && (
            <span className="bb-tag bb-tag--neutral shrink-0">
              <Archive className="bb-ico" aria-hidden />
              Archived
            </span>
          )}
        </h2>
        <p className="bb-muted m-0 truncate text-[12px]" title={subtitle}>
          {subtitle}
        </p>
      </div>
      <VoiceHeaderButtons conversationId={detail.id} kind={detail.kind} archived={detail.archived} />
      <Button
        size="sm"
        variant="ghost"
        icon={Users}
        className="hidden sm:inline-flex"
        aria-label={`Members, ${detail.memberCount}`}
        onClick={() => onOpenDialog("members")}
      >
        {detail.memberCount}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={Pin}
        className="hidden sm:inline-flex"
        aria-label={`Pinned messages, ${detail.pinnedCount}`}
        onClick={() => onOpenDialog("pinned")}
      >
        {detail.pinnedCount}
      </Button>
      <Menu
        label="Notifications for this conversation"
        align="end"
        items={notifyItems}
        trigger={<IconButton label={`Notifications: ${levelLabel[detail.notifyLevel].toLowerCase()}. Change`} icon={NotifyIcon} />}
      />
      <IconButton label="Search in this conversation" icon={Search} pressed={searchOpen} onClick={onToggleSearch} />
      <Menu
        label="Conversation options"
        align="end"
        items={moreItems}
        trigger={<IconButton label="Conversation options" icon={Ellipsis} />}
      />
    </header>
  );
}
