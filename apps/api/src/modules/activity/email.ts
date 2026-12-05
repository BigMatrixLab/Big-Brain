import { formatDate, formatTime } from "@big-brain/shared";

// Plain-text emails for the Superadmin activity email (feature-plan.md, Notifications).
// Never put salaries, passwords, codes, file contents or chat text in these.

export const FOOTER = "Change these emails in Settings > Notifications.";

export interface EmailEvent {
  actorId: string | null;
  text: string;
  place: string | null;
  link: string | null;
  createdAt: number;
}

const upperFirst = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "Thu 20 Nov 2026, 3:40 pm Dhaka time". */
export function dhakaStamp(at: number): string {
  return `${formatDate(at)}, ${formatTime(at).toLowerCase()} Dhaka time`;
}

/** "3:40 pm" in Dhaka time. */
export function dhakaClock(at: number): string {
  return formatTime(at).toLowerCase();
}

/** "Farhan Mahmud moved Login page to Done" (no place). System events have no actor name. */
export function headline(event: EmailEvent, actorName: string | null): string {
  return event.actorId && actorName ? `${actorName} ${event.text}` : upperFirst(event.text);
}

/** "Farhan Mahmud moved Login page to Done in Scriptor". */
export function sentence(event: EmailEvent, actorName: string | null): string {
  const base = headline(event, actorName);
  return event.place ? `${base} in ${event.place}` : base;
}

export function absoluteLink(appUrl: string, link: string | null): string | null {
  return link ? `${appUrl.replace(/\/+$/, "")}${link}` : null;
}

/** One Instant email. Subject is at most 120 characters. */
export function instantEmail(event: EmailEvent, actorName: string | null, appUrl: string): { subject: string; text: string } {
  const subject = (event.actorId && actorName ? headline(event, actorName) : `Big Brain: ${event.text}`).slice(0, 120);
  const link = absoluteLink(appUrl, event.link);
  const lines = [`${sentence(event, actorName)}.`, dhakaStamp(event.createdAt)];
  if (link) lines.push("", link);
  lines.push("", FOOTER);
  return { subject, text: `${lines.join("\n")}\n` };
}
