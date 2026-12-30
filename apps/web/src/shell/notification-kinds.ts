import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  AtSign,
  Banknote,
  CircleAlert,
  Calendar,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Clock,
  FilePlus2,
  FolderKanban,
  HandHelping,
  FolderTree,
  KeyRound,
  Landmark,
  MessageCircle,
  MessageSquare,
  ReceiptText,
  Reply,
  Shield,
  ShieldCheck,
  Stamp,
  Timer,
  Trash2,
} from "lucide-react";
import type { NotificationKind } from "@big-brain/types";

type KindTone = "accent" | "success" | "attention" | "danger";

const TONE_VAR: Record<KindTone, string> = {
  accent: "var(--accent-text)",
  success: "var(--success)",
  attention: "var(--attention)",
  danger: "var(--danger)",
};

/** Icon and tint for each kind, from the icon vocabulary (decision 0009). */
export const NOTIFICATION_KINDS: Record<NotificationKind, { icon: LucideIcon; tone: KindTone; word: string }> = {
  card_assigned: { icon: FolderKanban, tone: "accent", word: "Card" },
  card_due: { icon: Clock, tone: "attention", word: "Due soon" },
  relief_requested: { icon: HandHelping, tone: "attention", word: "Relief request" },
  relief_answered: { icon: HandHelping, tone: "accent", word: "Relief" },
  mention: { icon: AtSign, tone: "accent", word: "Mention" },
  comment: { icon: MessageCircle, tone: "accent", word: "Comment" },
  direct_message: { icon: MessageSquare, tone: "accent", word: "Message" },
  thread_reply: { icon: Reply, tone: "accent", word: "Reply" },
  channel_message: { icon: MessageSquare, tone: "accent", word: "Message" },
  urgent_message: { icon: CircleAlert, tone: "attention", word: "Urgent" },
  chat_reminder: { icon: AlarmClock, tone: "attention", word: "Reminder" },
  meeting_invite: { icon: Calendar, tone: "accent", word: "Meeting" },
  meeting_changed: { icon: Calendar, tone: "attention", word: "Meeting changed" },
  meeting_soon: { icon: Timer, tone: "attention", word: "Starting soon" },
  meeting_started: { icon: CalendarCheck, tone: "accent", word: "Starting now" },
  logbook_missing: { icon: AlarmClock, tone: "danger", word: "Log Book" },
  expense_submitted: { icon: ReceiptText, tone: "attention", word: "Needs approval" },
  expense_approved: { icon: CircleCheck, tone: "success", word: "Approved" },
  expense_rejected: { icon: CircleX, tone: "danger", word: "Rejected" },
  expense_paid: { icon: Banknote, tone: "success", word: "Paid" },
  fund_deadline: { icon: Clock, tone: "attention", word: "Call closing" },
  fund_call_assigned: { icon: Landmark, tone: "accent", word: "Funding call" },
  leave_requested: { icon: Calendar, tone: "attention", word: "Leave request" },
  leave_decided: { icon: CalendarCheck, tone: "accent", word: "Leave" },
  leave_cancelled: { icon: Calendar, tone: "attention", word: "Leave cancelled" },
  document_issued: { icon: Stamp, tone: "success", word: "Document" },
  document_requested: { icon: FilePlus2, tone: "attention", word: "Document request" },
  document_request_declined: { icon: CircleX, tone: "danger", word: "Request declined" },
  document_expiring: { icon: Timer, tone: "attention", word: "Expiring" },
  storage_warning: { icon: Shield, tone: "attention", word: "Storage" },
  document_deletion_requested: { icon: Trash2, tone: "danger", word: "Needs approval" },
  document_deletion_decided: { icon: ShieldCheck, tone: "accent", word: "Deletion" },
  explorer_shared: { icon: FolderTree, tone: "accent", word: "Shared" },
  role_changed: { icon: ShieldCheck, tone: "accent", word: "Role" },
  password_reset_requested: { icon: KeyRound, tone: "attention", word: "Password reset" },
  two_factor_reminder: { icon: Shield, tone: "attention", word: "Security" },
};

/** `--tone` for the round icon tile. */
export function kindToneStyle(kind: NotificationKind): CSSProperties {
  return { "--tone": TONE_VAR[NOTIFICATION_KINDS[kind].tone] } as CSSProperties;
}
