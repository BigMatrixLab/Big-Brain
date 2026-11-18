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
  | "document_issued"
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

/** Theme, mode and sounds, stored on the profile (decision 0008). */
export interface AppearancePrefs {
  theme: "standard" | "fui";
  mode: "auto" | "light" | "dark";
  sounds: boolean;
}

export type TwoFactorMethod = "app" | "email";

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

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
}

/** A browser push subscription, as `PushSubscription.toJSON()` returns it. */
export interface PushSubscriptionInput {
  endpoint?: string;
  expirationTime?: number | null;
  keys?: Record<string, string>;
}
