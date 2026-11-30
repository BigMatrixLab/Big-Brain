"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, MessageSquare } from "lucide-react";
import { formatDayKey } from "@big-brain/shared";
import { Avatar, Button, RoleBadge, RoleName, cx, type AvatarSize } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { usePeopleLinks } from "./people-links";
import { placeCard, type CardPlacement } from "./place-card";

export interface PersonLinkTarget {
  id: string;
  name: string;
  role?: { name: string; color: string };
  avatarUrl?: string;
}

export interface PersonLinkProps {
  person: PersonLinkTarget;
  /** Show the photo (or initials) before the name. Pass a size to change it. */
  avatar?: boolean | AvatarSize;
  /** Text to show instead of the name, for example "You" or a first name. */
  children?: ReactNode;
  /** Pass false to skip the hover card, for names inside a row that is itself a link or button. */
  hoverCard?: boolean;
  /** Show the name in the role colour. Off by default so a name looks the same as before it became a link. */
  colored?: boolean;
  className?: string;
}

const SHOW_DELAY = 350;
const HIDE_DELAY = 150;

/**
 * A person's name. It links to their profile only when the API said the viewer may open
 * it (a plain name otherwise). On hover or keyboard focus it shows a small card with photo, role, leave and a
 * Message button. Touch screens skip the card and just follow the link.
 */
export function PersonLink({ person, avatar, children, hoverCard = true, colored = false, className }: PersonLinkProps) {
  const { canOpen } = usePeopleLinks();
  // The name keeps whatever look the screen already gave it; `colored` opts in to the role colour.
  const label = children ?? (colored ? <RoleName name={person.name} color={person.role?.color} /> : person.name);
  const face = avatar ? <Avatar name={person.name} color={person.role?.color} src={person.avatarUrl} size={typeof avatar === "string" ? avatar : "sm"} decorative /> : null;

  // Plain inline text unless there is a photo, so the name sits exactly where it did.
  const layout = face ? "inline-flex min-w-0 items-center gap-2" : "";

  if (!canOpen(person.id)) {
    return (
      <span className={cx(layout, className)}>
        {face}
        {label}
      </span>
    );
  }

  const link = (
    <Link
      href={routes.person(person.id)}
      onClick={(event) => event.stopPropagation()}
      className={cx(layout, "rounded-control text-inherit no-underline hover:underline focus-visible:shadow-focus focus-visible:outline-none", !hoverCard && className)}
    >
      {face}
      {label}
    </Link>
  );
  return hoverCard ? (
    <WithHoverCard person={person} className={className}>
      {link}
    </WithHoverCard>
  ) : (
    link
  );
}

function WithHoverCard({ person, className, children }: { person: PersonLinkTarget; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const later = useCallback((next: boolean, delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), delay);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    later(true, SHOW_DELAY);
  };
  const onFocus = (event: FocusEvent) => {
    // Keyboard focus only: a click that focuses the link is already navigating.
    if ((event.target as Element).matches(":focus-visible")) later(true, 0);
  };
  const onBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && wrap.current?.contains(next)) return;
    later(false, HIDE_DELAY);
  };

  // The card is a sibling of the link (not a portal), so Tab moves from the name to the Message button.
  return (
    <span ref={wrap} className={cx("min-w-0", className)} onPointerEnter={onPointerEnter} onPointerLeave={() => later(false, HIDE_DELAY)} onFocus={onFocus} onBlur={onBlur}>
      {children}
      {open ? <HoverCard person={person} anchor={wrap.current} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

function HoverCard({ person, anchor, onClose }: { person: PersonLinkTarget; anchor: HTMLElement | null; onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const { viewer } = useViewer();
  const { onLeaveUntil } = usePeopleLinks();
  const ref = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<CardPlacement | null>(null);
  const [message, messaging] = useAction(() => api.chat.startDm([person.id]));
  const until = onLeaveUntil(person.id);

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || !anchor) return;
    const measure = () => {
      const box = anchor.getBoundingClientRect();
      setPlace(placeCard(box, { width: card.offsetWidth, height: card.offsetHeight }, { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }));
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [anchor]);

  return (
    <span
      ref={ref}
      id={id}
      role="group"
      aria-label={`${person.name}, summary`}
      className="fixed z-[60] flex w-[min(18rem,calc(100vw-1rem))] flex-col gap-3 rounded-card border border-separator bg-surface p-3.5 whitespace-normal text-left font-normal shadow-menu"
      style={{ left: place?.left ?? -9999, top: place?.top ?? -9999 }}
    >
      <span className="flex items-center gap-3">
        <Avatar name={person.name} color={person.role?.color} src={person.avatarUrl} size="lg" decorative />
        <span className="flex min-w-0 flex-col items-start gap-1">
          <RoleName name={person.name} color={person.role?.color} className="type-ui truncate font-semibold" />
          {person.role ? <RoleBadge role={person.role} /> : null}
        </span>
      </span>
      {until ? (
        <span className="inline-flex items-center gap-1.5 type-meta text-text-muted">
          <CalendarCheck className="bb-ico" aria-hidden />
          On leave until {formatDayKey(until)}
        </span>
      ) : null}
      {person.id !== viewer.id ? (
        <Button
          size="sm"
          variant="secondary"
          icon={MessageSquare}
          busy={messaging.busy}
          busyLabel="Opening..."
          onClick={async () => {
            const dm = await message();
            if (!dm) return;
            onClose();
            router.push(routes.chat(dm.id));
          }}
        >
          Message
        </Button>
      ) : null}
      {messaging.error ? (
        <span role="alert" className="type-meta text-danger">
          {messaging.error.message}
        </span>
      ) : null}
    </span>
  );
}
