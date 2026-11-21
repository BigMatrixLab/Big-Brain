// Types for calendar sync (docs/01-product/google-calendar-sync-plan.md): the
// per-person calendar link (an .ics feed) and the direct Google Calendar sync.

/** What reaches the person's calendar. Defaults: meetings, card deadlines and Log Book on; led projects off. */
export interface CalendarItemSettings {
  /** Meetings they organise or are invited to. */
  meetings: boolean;
  /** Due dates of cards assigned to them. */
  cardDeadlines: boolean;
  /** The weekly Log Book deadline, Thursday 11:59 PM Dhaka. Never sent to people exempt from the Log Book. */
  logbook: boolean;
  /** Due dates of every open card in projects they lead. */
  ledProjects: boolean;
}

/** The calendar link. The address itself is shown only once, when it is created or reset. */
export interface CalendarLinkState {
  active: boolean;
  /** UTC ISO. */
  createdAt: string | null;
  /** When a calendar app last fetched it (UTC ISO), tracked to within 10 minutes. */
  lastFetchedAt: string | null;
}

/** A link just created or reset. Never returned again. */
export interface CalendarLink {
  /** https://<site>/api/v1/calendar/<secret>.ics */
  url: string;
  /** The same address as webcal://, which calendar apps open as a subscription. */
  webcalUrl: string;
  /** Opens Google Calendar's "add by URL" screen with the link filled in. */
  googleUrl: string;
  createdAt: string;
}

export type GoogleCalendarStatus = "not_connected" | "connected" | "needs_reconnect" | "disconnecting";

export interface GoogleCalendarState {
  /** False until an admin sets up Google sign-in for this Big Brain (docs/12-deployment/google-calendar.md). */
  available: boolean;
  status: GoogleCalendarStatus;
  /** The Google calendar's address, such as name@gmail.com, once known. */
  email: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  /** Why it needs reconnecting, in one sentence. */
  problem: string | null;
}

export interface CalendarSettings {
  items: CalendarItemSettings;
  link: CalendarLinkState;
  google: GoogleCalendarState;
}
