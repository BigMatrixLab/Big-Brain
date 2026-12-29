import type { TwoFactorMethod } from "./auth";
import type { EntityId, Level, Person, PersonStatus, Role } from "./core";

// Types for the people module: accounts, roles, sessions and personal settings.

/** A person as Admins and Superadmins see them on the People pages. */
export interface PersonAccount extends Person {
  /** UTC ISO timestamp of the last request from any session, or null if never signed in. */
  lastActiveAt: string | null;
  /** When the invite was sent. Set for everyone who joined by invite. */
  invitedAt?: string;
  /** When the account was deactivated, while it is. */
  deactivatedAt?: string;
  /** Active sessions on all devices. */
  sessionCount: number;
  /** Passkeys on the account. */
  passkeyCount: number;
  /** Dhaka day the account will be deactivated at 18:00 (offboarding), while one is scheduled. */
  deactivateOn?: string;
}

/** Filters for the People list. Empty fields are ignored. */
export interface PeopleQuery {
  /** Matches name, email or title. */
  q?: string;
  roleId?: string;
  level?: Level;
  entityId?: EntityId;
  status?: PersonStatus;
}

/** Fields a person may change on their own profile. Email, role and level are not among them. */
export interface ProfileUpdate {
  name?: string;
  phone?: string;
  title?: string;
}

export interface InviteInput {
  name: string;
  email: string;
  roleId: string;
  level: Level;
  entityIds: EntityId[];
}

export type DeviceKind = "desktop" | "phone" | "tablet";

/** One signed-in browser or device. */
export interface AccountSession {
  id: string;
  personId: string;
  device: DeviceKind;
  /** "Windows PC", "iPhone". */
  deviceName: string;
  /** "Chrome 131". */
  browser: string;
  /** City from the IP address, "Dhaka". */
  city: string;
  ip: string;
  /** UTC ISO timestamps. */
  signedInAt: string;
  lastActiveAt: string;
  /** True for the session making this request. */
  current: boolean;
}

/** A role with how many people hold it. */
export interface RoleSummary extends Role {
  peopleCount: number;
}

export interface RoleInput {
  name: string;
  /** Hex colour, "#0e7490". */
  color: string;
  defaultLevel: Level;
}

/** The three ways a notification can reach someone. */
export type NotificationChannel = "inApp" | "email" | "push";

/** Events in the Notifications table of docs/01-product/feature-plan.md that a person can tune. */
export type NotificationPrefEvent =
  | "messages"
  | "meeting_changes"
  | "meeting_soon"
  | "cards"
  | "logbook_missing"
  | "expense_submitted"
  | "expense_decided"
  | "fund_deadlines"
  | "leave"
  | "document_issued"
  | "document_expiry"
  | "password_reset_requested"
  | "new_device_sign_in";

/**
 * One channel for one event. `unavailable`: the plan does not send this event
 * on this channel. `always`: sent regardless, for safety or by rule.
 */
export interface NotificationPrefCell {
  state: "on" | "off" | "always" | "unavailable";
  /** Why it is fixed: "Shown at sign-in", "Kept on for security". */
  note?: string;
}

export interface NotificationPrefRow {
  event: NotificationPrefEvent;
  /** "Meeting invites and changes". */
  label: string;
  /** One line: "Invites, changes and cancellations". */
  description: string;
  inApp: NotificationPrefCell;
  email: NotificationPrefCell;
  push: NotificationPrefCell;
}

export interface NotificationPrefChange {
  event: NotificationPrefEvent;
  channel: NotificationChannel;
  enabled: boolean;
}

/** Accent colours offered in Standard. Green is the default. Values live in themes/standard/tokens.json. */
export const STANDARD_ACCENTS = ["green", "amber", "blue", "violet", "pink", "teal", "graphite", "orange", "lime", "cyan", "fuchsia", "navy", "slate", "sage"] as const;
export type StandardAccent = (typeof STANDARD_ACCENTS)[number];

/** Accent colours offered in FUI. Signal green is the default. Values live in themes/fui/tokens.json. */
export const FUI_ACCENTS = ["green", "cyan", "teal", "lime", "amber", "magenta", "orange", "lemon", "purple", "sakura", "mint", "radium", "arc", "fuchsia"] as const;
export type FuiAccent = (typeof FUI_ACCENTS)[number];

/** Each theme remembers its own accent, so switching theme keeps both choices. */
export interface AccentPrefs {
  standard: StandardAccent;
  fui: FuiAccent;
}

export const DEFAULT_ACCENTS: AccentPrefs = { standard: "green", fui: "green" };

/** Theme, mode, accent colours and sounds, stored on the profile (decision 0008). */
export interface AppearancePrefs {
  theme: "standard" | "fui";
  mode: "auto" | "light" | "dark";
  accent: AccentPrefs;
  sounds: boolean;
}

/** What a client sends to save appearance. Leaving out the accent keeps the saved one. */
export type AppearanceInput = Omit<AppearancePrefs, "accent"> & { accent?: AccentPrefs };


/** The signed-in person's password and 2FA status. */
export interface SecurityOverview {
  twoFactorEnabled: boolean;
  /** Admins and Superadmins must use 2FA. */
  twoFactorRequired: boolean;
  methods: TwoFactorMethod[];
  /** Unused recovery codes, 0 to 10. */
  recoveryCodesLeft: number;
  /** UTC ISO timestamp, or null if never changed since setup. */
  passwordChangedAt: string | null;
}

/** A browser push subscription, as `PushSubscription.toJSON()` returns it. */
/**
 * Finishing account setup. `on`: notifications are on for this device (the API checks a push subscription exists).
 * `unsupported`: this browser or device cannot do push at all, so there is nothing to turn on.
 */
export interface CompleteSetupInput {
  notifications: "on" | "unsupported";
}

export interface PushSubscriptionInput {
  endpoint?: string;
  expirationTime?: number | null;
  keys?: Record<string, string>;
}
