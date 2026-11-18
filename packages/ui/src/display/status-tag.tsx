import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  Banknote,
  BellOff,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Pencil,
  Play,
  SendHorizontal,
  Stamp,
  TrendingUp,
} from "lucide-react";
import { cx } from "../lib/cx";

/** Colour family of a tag: green done, indigo attention, red problem, amber-soft live, grey neutral. */
export type StatusTone = "done" | "amber" | "red" | "signal" | "neutral";

/** Every named state. The same word means the same state in every module. */
export type StatusName =
  | "done"
  | "approved"
  | "submitted"
  | "paid"
  | "issued"
  | "due-soon"
  | "late"
  | "pending"
  | "problem"
  | "missing"
  | "rejected"
  | "over-budget"
  | "live"
  | "draft"
  | "muted";

export interface StatusDefinition {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
}

/** Icon, word and tone for each state, from design/components/standard/StatusTag/preview.html. */
export const STATUS_TAGS: Record<StatusName, StatusDefinition> = {
  done: { label: "Done", tone: "done", icon: CircleCheck },
  approved: { label: "Approved", tone: "done", icon: CircleCheck },
  submitted: { label: "Submitted", tone: "done", icon: SendHorizontal },
  paid: { label: "Paid", tone: "done", icon: Banknote },
  issued: { label: "Issued", tone: "done", icon: Stamp },
  "due-soon": { label: "Due soon", tone: "amber", icon: Clock },
  late: { label: "Late", tone: "amber", icon: AlarmClock },
  pending: { label: "Pending", tone: "amber", icon: CircleDashed },
  problem: { label: "Problem", tone: "red", icon: CircleAlert },
  missing: { label: "Missing", tone: "red", icon: CircleAlert },
  rejected: { label: "Rejected", tone: "red", icon: CircleX },
  "over-budget": { label: "Over budget", tone: "red", icon: TrendingUp },
  live: { label: "Live", tone: "signal", icon: Play },
  draft: { label: "Draft", tone: "neutral", icon: Pencil },
  muted: { label: "Muted", tone: "neutral", icon: BellOff },
};

interface StatusTagBase {
  className?: string;
  /** Set when the tag sits on a panel surface, so FUI's corner cut matches what is behind it. */
  onPanel?: boolean;
}

/** A named state. `children` replaces the word ("2 overdue"), `tone` and `icon` override the defaults. */
interface NamedStatusTagProps extends StatusTagBase {
  status: StatusName;
  tone?: StatusTone;
  icon?: LucideIcon;
  children?: ReactNode;
}

/** A custom state: give the tone, an icon and the word yourself. */
interface CustomStatusTagProps extends StatusTagBase {
  status?: undefined;
  tone: StatusTone;
  icon: LucideIcon;
  children: ReactNode;
}

export type StatusTagProps = NamedStatusTagProps | CustomStatusTagProps;

/** Tag with an icon and one word for a state. The word is the accessible text; the icon is hidden. Spec: design/components/standard/StatusTag. */
export function StatusTag(props: StatusTagProps) {
  const preset = props.status ? STATUS_TAGS[props.status] : undefined;
  const tone = props.tone ?? preset?.tone ?? "neutral";
  const Icon = props.icon ?? preset?.icon;
  return (
    <span className={cx("bb-tag", `bb-tag--${tone}`, "bb-cut bb-cut--br", props.onPanel && "bb-on-panel", props.className)}>
      {Icon && <Icon className="bb-ico" aria-hidden />}
      {props.children ?? preset?.label}
    </span>
  );
}
