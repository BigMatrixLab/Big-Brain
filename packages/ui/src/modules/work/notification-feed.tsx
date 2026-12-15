import { useId, useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AtSign,
  Banknote,
  BookOpen,
  Calendar,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  Clock,
  FolderKanban,
  Info,
  MessageCircle,
  MessageSquare,
  ReceiptText,
  RotateCcw,
  Settings,
  Stamp,
} from "lucide-react";
import { displayDayKey, formatDateTime, formatRelative, formatShortDate, formatTime } from "@big-brain/shared";
import { cardCodeStyle } from "../../lib/card-code";
import { CardScroll } from "../../lib/card-scroll";
import { cx } from "../../lib/cx";
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { EmptyState } from "../../display/empty-state";
import { LoadingRegion, SkeletonItem } from "../../display/loader";

type DateInput = Date | string | number;

export type NotificationKind =
  | "mention"
  | "message"
  | "comment"
  | "card"
  | "approval"
  | "payment"
  | "deadline"
  | "log-book"
  | "meeting"
  | "document"
  | "system";

/** Icon and tone for each kind. Tones are tokens, so they follow the theme. */
export const NOTIFICATION_KINDS: Record<NotificationKind, { icon: LucideIcon; tone: string }> = {
  mention: { icon: AtSign, tone: "var(--accent)" },
  message: { icon: MessageSquare, tone: "var(--accent)" },
  comment: { icon: MessageCircle, tone: "var(--accent)" },
  card: { icon: FolderKanban, tone: "var(--accent)" },
  approval: { icon: ReceiptText, tone: "var(--attention)" },
  payment: { icon: Banknote, tone: "var(--success)" },
  deadline: { icon: Clock, tone: "var(--danger)" },
  "log-book": { icon: BookOpen, tone: "var(--danger)" },
  meeting: { icon: Calendar, tone: "var(--attention)" },
  document: { icon: Stamp, tone: "var(--success)" },
  system: { icon: Info, tone: "var(--text-muted)" },
};

export interface NotificationAction {
  id: string;
  /** Verb first: "Approve", "Open", "Reply". */
  label: string;
  icon?: LucideIcon;
  /** The main action shows as a Secondary button; the rest are Ghost. */
  primary?: boolean;
}

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  /** Who did it. Shown first, in bold: "Nadia asked for ৳62,000 for Travel". */
  actor?: { id?: string; name: string };
  /** The rest of the sentence after the actor, or the whole sentence when there is no actor. */
  text: string;
  /** ISO timestamp (UTC). */
  createdAt: string;
  read: boolean;
  /** Where the item opens. Without it, `onOpen` is called. */
  href?: string;
  /** Inline actions for simple decisions (Approve, Reply). */
  actions?: NotificationAction[];
  /** Outcome after an inline action, for example "Approved". Replaces the actions. */
  resolved?: string;
}

export interface NotificationFeedProps {
  items: NotificationItem[];
  title?: string;
  onOpen?: (item: NotificationItem) => void;
  /** Return a promise to show the button as busy until it settles. */
  onAction?: (itemId: string, actionId: string) => void | Promise<void>;
  /** Shows Mark all read in the header. */
  onMarkAllRead?: () => void;
  /** Shows the settings shortcut in the header. */
  onOpenSettings?: () => void;
  loading?: boolean;
  /** Load error. Shows the message with Retry. */
  error?: string;
  onRetry?: () => void;
  now?: DateInput;
  /** Heading level for the title. */
  headingLevel?: 2 | 3;
  /** Inside the card, under the list: usually a "View all notifications" link. */
  footer?: ReactNode;
  className?: string;
  /** "viewport": in FUI the list stops at the bottom of the window and scrolls inside the card. See CardScroll. */
  fit?: "viewport";
  /** More items can be loaded: reaching the end of the list loads them (see CardScroll). */
  onReachEnd?: () => void;
  /** Optional renderer for the actor name, e.g. to link to a profile. */
  renderActor?: (actor: NonNullable<NotificationItem["actor"]>) => ReactNode;
}

type Group = { key: string; label: string; items: NotificationItem[] };

function groupByDay(items: NotificationItem[], now: DateInput): Group[] {
  const today = displayDayKey(now);
  const yesterday = displayDayKey(new Date(now).getTime() - 86_400_000);
  const groups: Group[] = [
    { key: "today", label: "Today", items: [] },
    { key: "yesterday", label: "Yesterday", items: [] },
    { key: "earlier", label: "Earlier", items: [] },
  ];
  const sorted = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const item of sorted) {
    const day = displayDayKey(item.createdAt);
    const group = day === today ? groups[0] : day === yesterday ? groups[1] : groups[2];
    group?.items.push(item);
  }
  return groups.filter((g) => g.items.length > 0);
}

function whenText(createdAt: string, now: DateInput): string {
  const day = displayDayKey(createdAt);
  if (day === displayDayKey(now)) return formatRelative(createdAt, now);
  if (day === displayDayKey(new Date(now).getTime() - 86_400_000)) return `Yesterday ${formatTime(createdAt)}`;
  return `${formatShortDate(createdAt)}, ${formatTime(createdAt)}`;
}

/** The notification list, grouped by day. Spec: design/components/standard/NotificationFeed. */
export function NotificationFeed({
  items,
  title = "Notifications",
  onOpen,
  onAction,
  onMarkAllRead,
  onOpenSettings,
  loading,
  error,
  onRetry,
  now = Date.now(),
  headingLevel = 2,
  footer,
  className,
  fit,
  onReachEnd,
  renderActor,
}: NotificationFeedProps) {
  const headingId = `bbnf${useId().replace(/:/g, "")}`;
  const [busy, setBusy] = useState<Record<string, string>>({});
  const unread = items.filter((i) => !i.read).length;
  const Heading = `h${headingLevel}` as const;

  const runAction = async (item: NotificationItem, action: NotificationAction) => {
    if (!onAction || busy[item.id]) return;
    const result = onAction(item.id, action.id);
    if (!result || typeof (result as Promise<void>).then !== "function") return;
    setBusy((b) => ({ ...b, [item.id]: action.id }));
    try {
      await result;
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[item.id];
        return next;
      });
    }
  };

  let body: ReactNode;
  if (loading) {
    body = (
      <LoadingRegion label="Loading notifications" className="flex flex-col gap-4 px-3 py-3">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonItem key={i} leading="avatar" />
        ))}
      </LoadingRegion>
    );
  } else if (error) {
    body = (
      <EmptyState
        alert
        icon={CircleAlert}
        title="Notifications did not load"
        headingLevel={headingLevel === 2 ? 3 : 4}
        action={
          onRetry && (
            <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry}>
              Retry
            </Button>
          )
        }
      >
        {error}
      </EmptyState>
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon={CheckCheck}
        tone="success"
        title="You are all caught up"
        headingLevel={headingLevel === 2 ? 3 : 4}
      >
        Mentions, approvals and deadlines will show up here.
      </EmptyState>
    );
  } else {
    body = groupByDay(items, now).map((group) => (
      <div key={group.key}>
        <span className="bb-label bb-notif__group block" id={`${headingId}-${group.key}`}>
          {group.label}
        </span>
        <ul className="m-0 list-none p-0" aria-labelledby={`${headingId}-${group.key}`}>
          {group.items.map((item) => (
            <NotificationRow
              key={item.id}
              item={item}
              now={now}
              onOpen={onOpen}
              busyAction={busy[item.id]}
              onAction={onAction ? (action) => void runAction(item, action) : undefined}
              renderActor={renderActor}
            />
          ))}
        </ul>
      </div>
    ));
  }

  return (
    <section className={cx("bb-list bb-cut w-full", className)} style={cardCodeStyle(title)} aria-labelledby={headingId}>
      <div className="bb-list__head">
        <Heading id={headingId} className="bb-section m-0 standard:text-[15px]">
          {title}
          {unread > 0 && <span className="bb-sr">, {unread} unread</span>}
        </Heading>
        <span className="bb-panel__actions flex gap-0.5">
          {onMarkAllRead && (
            <Button
              variant="ghost"
              size="sm"
              icon={CheckCheck}
              disabled={unread === 0 || loading}
              onClick={onMarkAllRead}
            >
              Mark all read
            </Button>
          )}
          {onOpenSettings && (
            <IconButton label="Notification settings" icon={Settings} size="sm" onClick={onOpenSettings} />
          )}
        </span>
      </div>
      <CardScroll className="bb-list__scroll" fit={fit} onReachEnd={onReachEnd}>
        {body}
      </CardScroll>
      {footer ? <div className="bb-list__foot">{footer}</div> : null}
    </section>
  );
}

interface NotificationRowProps {
  item: NotificationItem;
  now: DateInput;
  onOpen?: (item: NotificationItem) => void;
  onAction?: (action: NotificationAction) => void;
  busyAction?: string;
  renderActor?: (actor: NonNullable<NotificationItem["actor"]>) => ReactNode;
}

function NotificationRow({ item, now, onOpen, onAction, busyAction, renderActor }: NotificationRowProps) {
  const look = NOTIFICATION_KINDS[item.kind];
  const Icon = look.icon;
  const sentence = (
    <>
      {!item.read && <span className="bb-sr">Unread. </span>}
      {item.actor && <b>{item.actor.name}</b>}
      {item.actor ? ` ${item.text}` : item.text}
    </>
  );
  const textClass = "bb-notif__text block w-full";
  const resetClass =
    "cursor-pointer border-0 bg-transparent py-0 pl-0 text-left text-[inherit] no-underline font-[inherit]";
  const actions = item.resolved ? [] : (item.actions ?? []);

  return (
    <li className={cx("bb-notif", !item.read && "is-unread")} style={{ "--tone": look.tone } as CSSProperties}>
      <span className="bb-icon-tile bb-icon-tile--round" aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        {renderActor && item.actor ? (
          <div className={textClass}>
            {!item.read && <span className="bb-sr">Unread. </span>}
            <b>{renderActor(item.actor)}</b>{" "}
            {item.href ? (
              <a className={cx(resetClass, "inline")} href={item.href} onClick={() => onOpen?.(item)}>
                {item.text}
              </a>
            ) : onOpen ? (
              <button type="button" className={cx(resetClass, "inline")} onClick={() => onOpen(item)}>
                {item.text}
              </button>
            ) : (
              item.text
            )}
          </div>
        ) : item.href ? (
          <a className={cx(textClass, resetClass)} href={item.href} onClick={() => onOpen?.(item)}>
            {sentence}
          </a>
        ) : onOpen ? (
          <button type="button" className={cx(textClass, resetClass)} onClick={() => onOpen(item)}>
            {sentence}
          </button>
        ) : (
          <div className={textClass}>{sentence}</div>
        )}
        <div className="bb-notif__time">
          <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
            {whenText(item.createdAt, now)}
          </time>
        </div>
        {item.resolved && (
          <div className="bb-notif__time mt-1 flex items-center gap-1 text-success">
            <CircleCheck className="bb-ico" aria-hidden />
            {item.resolved}
          </div>
        )}
      </div>
      {/* Inline actions sit at the row's end, as real buttons, centred against the text. */}
      {actions.length > 0 && onAction && (
        <div className="bb-notif__actions bb-notif__actions--end">
          {actions.map((action) => (
            <Button
              key={action.id}
              variant={action.primary ? "solid" : "secondary"}
              size="sm"
              icon={action.icon}
              busy={busyAction === action.id}
              busyLabel={`${action.label}...`}
              disabled={Boolean(busyAction) && busyAction !== action.id}
              onClick={() => onAction(action)}
              aria-label={action.label}
            >
              {/* Phones: a quiet action with an icon shrinks to the icon, so the row stays one line tall. */}
              {action.icon && !action.primary ? <span className="max-sm:sr-only">{action.label}</span> : action.label}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
