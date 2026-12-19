import type { LucideIcon } from "lucide-react";
import {
  Landmark,
  Archive,
  Banknote,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Download,
  Eye,
  FileText,
  FolderTree,
  KeyRound,
  LockOpen,
  LogOut,
  Mail,
  Headphones,
  MessageSquare,
  MicOff,
  Pencil,
  Plus,
  RefreshCw,
  ScreenShareOff,
  Shield,
  ShieldCheck,
  Stamp,
  Tag,
  Trash2,
  Undo2,
  UserPlus,
  UserX,
  Users,
  Wallet,
} from "lucide-react";
import type { AuditAction, AuditCategory } from "@big-brain/types";

export interface AuditActionMeta {
  /** Sentence case, past tense: "Role changed". */
  label: string;
  icon: LucideIcon;
  category: AuditCategory;
}

/** Label, icon and area for every audited action. Icons come from the vocabulary in icons.json. */
export const AUDIT_ACTIONS: Record<AuditAction, AuditActionMeta> = {
  "person.invited": { label: "Person invited", icon: UserPlus, category: "people" },
  "person.invite_resent": { label: "Invite sent again", icon: Mail, category: "people" },
  "person.invite_revoked": { label: "Invite withdrawn", icon: Undo2, category: "people" },
  "person.role_changed": { label: "Role changed", icon: Tag, category: "people" },
  "person.level_changed": { label: "Permission level changed", icon: ShieldCheck, category: "people" },
  "person.entities_changed": { label: "Entities changed", icon: Users, category: "people" },
  "person.password_reset": { label: "Password reset", icon: KeyRound, category: "people" },
  "person.two_factor_reset": { label: "2FA reset", icon: Shield, category: "people" },
  "person.deactivated": { label: "Account deactivated", icon: UserX, category: "people" },
  "person.reactivated": { label: "Account reactivated", icon: CircleCheck, category: "people" },
  "person.deleted": { label: "Account deleted", icon: UserX, category: "people" },
  "person.profile_edited": { label: "Profile edited", icon: Pencil, category: "people" },
  "person.email_changed": { label: "Email changed", icon: Pencil, category: "people" },
  "person.offboarded": { label: "Person offboarded", icon: UserX, category: "people" },
  "person.deactivation_scheduled": { label: "Deactivation scheduled", icon: CalendarCheck, category: "people" },
  "person.deactivation_cancelled": { label: "Deactivation cancelled", icon: Undo2, category: "people" },
  "session.revoked": { label: "Session signed out", icon: LogOut, category: "sessions" },
  "session.revoked_all": { label: "Signed out everywhere", icon: LogOut, category: "sessions" },
  "role.created": { label: "Role created", icon: Plus, category: "roles" },
  "role.updated": { label: "Role edited", icon: Pencil, category: "roles" },
  "account.password_changed": { label: "Password changed", icon: KeyRound, category: "security" },
  "account.recovery_codes_regenerated": { label: "Recovery codes replaced", icon: RefreshCw, category: "security" },
  "finance.fund_created": { label: "Fund added", icon: Landmark, category: "finance" },
  "finance.fund_edited": { label: "Fund details changed", icon: Pencil, category: "finance" },
  "finance.opportunity_approved": { label: "Funding call approved", icon: Landmark, category: "finance" },
  "finance.fund_tracker_access_changed": { label: "Fund tracker access changed", icon: Landmark, category: "finance" },
  "finance.transaction_created": { label: "Transaction added", icon: Wallet, category: "finance" },
  "finance.transaction_edited": { label: "Transaction edited", icon: Pencil, category: "finance" },
  "finance.transaction_voided": { label: "Transaction voided", icon: CircleX, category: "finance" },
  "finance.month_closed": { label: "Month closed", icon: CalendarCheck, category: "finance" },
  "finance.month_reopened": { label: "Month reopened", icon: LockOpen, category: "finance" },
  "finance.expense_decided": { label: "Expense request decided", icon: Banknote, category: "finance" },
  "finance.record_viewed": { label: "Finance record viewed", icon: Eye, category: "finance" },
  "leave.approved": { label: "Leave approved", icon: CircleCheck, category: "leave" },
  "leave.declined": { label: "Leave declined", icon: CircleX, category: "leave" },
  "leave.cancelled": { label: "Leave cancelled", icon: Undo2, category: "leave" },
  "leave.recorded": { label: "Leave recorded for someone", icon: CalendarCheck, category: "leave" },
  "leave.adjusted": { label: "Leave balance adjusted", icon: Pencil, category: "leave" },
  "leave.type_changed": { label: "Leave type changed", icon: Pencil, category: "leave" },
  "leave.holiday_changed": { label: "Holiday changed", icon: CalendarCheck, category: "leave" },
  "leave.eligibility_changed": { label: "Leave eligibility changed", icon: Users, category: "leave" },
  "leave.attachment_viewed": { label: "Leave attachment viewed", icon: Eye, category: "leave" },
  "document.issued": { label: "Document issued", icon: Stamp, category: "documents" },
  "document.requested": { label: "Document requested", icon: Plus, category: "documents" },
  "document.request_declined": { label: "Document request declined", icon: CircleX, category: "documents" },
  "document.request_withdrawn": { label: "Document request withdrawn", icon: Undo2, category: "documents" },
  "document.revised": { label: "Document revised", icon: FileText, category: "documents" },
  "document.revoked": { label: "Document revoked", icon: CircleX, category: "documents" },
  "document.viewed": { label: "Document viewed", icon: Eye, category: "documents" },
  "document.deletion_requested": { label: "Deletion requested", icon: Trash2, category: "documents" },
  "document.deleted": { label: "File deleted", icon: Trash2, category: "documents" },
  "document.deletion_declined": { label: "Deletion declined", icon: CircleX, category: "documents" },
  "document.deletion_withdrawn": { label: "Deletion withdrawn", icon: Undo2, category: "documents" },
  "document.explorer_shared": { label: "Explorer shared", icon: FolderTree, category: "documents" },
  "document.explorer_viewed": { label: "Explorer viewed", icon: Eye, category: "documents" },
  "document.organised": { label: "Document details changed", icon: FileText, category: "documents" },
  "storage.exported": { label: "Stored files exported", icon: FileText, category: "documents" },
  "chat.exported": { label: "Chat exported", icon: MessageSquare, category: "other" },
  "chat.channel_archived": { label: "Channel archived", icon: Archive, category: "other" },
  "chat.channel_restored": { label: "Channel restored", icon: Archive, category: "other" },
  "chat.channel_deleted": { label: "Channel deleted", icon: Trash2, category: "other" },
  "chat.group_created": { label: "User group created", icon: Plus, category: "other" },
  "chat.group_changed": { label: "User group changed", icon: Pencil, category: "other" },
  "chat.group_deleted": { label: "User group deleted", icon: Trash2, category: "other" },
  "chat.category_created": { label: "Chat category created", icon: Plus, category: "other" },
  "chat.category_renamed": { label: "Chat category renamed", icon: Pencil, category: "other" },
  "chat.category_deleted": { label: "Chat category deleted", icon: Trash2, category: "other" },
  "clip.deleted": { label: "Clip deleted", icon: Trash2, category: "other" },
  "voice.room_created": { label: "Voice lounge created", icon: Headphones, category: "other" },
  "voice.room_updated": { label: "Voice room changed", icon: Headphones, category: "other" },
  "voice.room_access_changed": { label: "Meeting room access changed", icon: Headphones, category: "other" },
  "voice.room_deleted": { label: "Voice lounge removed", icon: Headphones, category: "other" },
  "voice.stage_changed": { label: "Voice stage changed", icon: Headphones, category: "other" },
  "voice.person_muted": { label: "Muted in a voice room", icon: MicOff, category: "other" },
  "voice.person_moved": { label: "Moved to another voice room", icon: Headphones, category: "other" },
  "voice.person_disconnected": { label: "Disconnected from a voice room", icon: LogOut, category: "other" },
  "voice.share_stopped": { label: "Screen share stopped by a moderator", icon: ScreenShareOff, category: "other" },
  "guest_meeting.created": { label: "Guest meeting created", icon: Headphones, category: "other" },
  "guest_meeting.ended": { label: "Guest meeting ended", icon: LogOut, category: "other" },
  "guest_meeting.deleted": { label: "Guest meeting deleted", icon: Trash2, category: "other" },
  "guest_meeting.guest_decided": { label: "Guest let in or turned away", icon: Headphones, category: "other" },
  "guest_meeting.updated": { label: "Guest meeting link or password changed", icon: Headphones, category: "other" },
  "guest_meeting.controls_changed": { label: "Guest meeting controls changed", icon: Headphones, category: "other" },
  "project.file_deleted": { label: "Project file deleted", icon: Trash2, category: "other" },
  "project.folder_deleted": { label: "Project folder deleted with its files", icon: Trash2, category: "other" },
  "project.note_deleted": { label: "Project note deleted", icon: Trash2, category: "other" },
  "project.note_changed": { label: "Project note changed by someone else", icon: Trash2, category: "other" },
  "trash.restored": { label: "Restored from Trash", icon: Archive, category: "other" },
  "audit.exported": { label: "Audit log exported", icon: Download, category: "other" },
};

export const AUDIT_CATEGORY_LABEL: Record<AuditCategory, string> = {
  people: "People",
  sessions: "Sessions",
  roles: "Roles",
  security: "Own account security",
  finance: "Finance",
  leave: "Leave",
  documents: "Documents",
  other: "Other",
};

/** Actions grouped by area, in the order the filter lists them. */
export function auditActionGroups(): Array<{ category: AuditCategory; label: string; actions: Array<{ action: AuditAction; label: string }> }> {
  const order: AuditCategory[] = ["people", "sessions", "roles", "security", "finance", "leave", "documents", "other"];
  return order.map((category) => ({
    category,
    label: AUDIT_CATEGORY_LABEL[category],
    actions: (Object.entries(AUDIT_ACTIONS) as Array<[AuditAction, AuditActionMeta]>)
      .filter(([, meta]) => meta.category === category)
      .map(([action, meta]) => ({ action, label: meta.label })),
  }));
}

/** True when a string from the URL names a real action. */
export function isAuditAction(value: string | null | undefined): value is AuditAction {
  return typeof value === "string" && Object.hasOwn(AUDIT_ACTIONS, value);
}
