import { resetSignatureMock } from "./people-signature-store";
import type { AccountSession, AppearancePrefs, EntityId, Level, NotificationPrefRow, Person, PersonAccount, Role, SecurityOverview } from "@big-brain/types";
import { hoursFromNow, people as fixturePeople, roles as fixtureRoles } from "../mock/fixtures";
import { resetOffboardingMock } from "./people-offboarding";
import { me } from "./people-mock-helpers";

// =====================================================================
// Mock
// =====================================================================

export interface StoredPerson extends PersonAccount {
  /** Signed in at least once, so reactivation returns them to Active rather than Invited. */
  everSignedIn: boolean;
  /** Soft delete for withdrawn invites. */
  deletedAt?: string;
}

export interface StoredSecurity {
  methods: SecurityOverview["methods"];
  recoveryCodesLeft: number;
  passwordChangedAt: string | null;
}

export interface PeopleState {
  people: StoredPerson[];
  roles: Role[];
  sessions: Array<Omit<AccountSession, "current">>;
  prefs: Map<string, NotificationPrefRow[]>;
  appearance: Map<string, AppearancePrefs>;
  /** People who turned push on for a device (the mock stands in for the subscription rows). */
  pushDevices: Set<string>;
  security: Map<string, StoredSecurity>;
}

export const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };
export const LEVELS: Level[] = ["member", "admin", "superadmin"];
export const LEVEL_WORD: Record<Level, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };
export const ENTITY_IDS: EntityId[] = ["solutions", "lab"];
export const HEX = /^#[0-9a-f]{6}$/i;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE = /^\+?[0-9 ()-]{7,20}$/;
/** The mock's way to show a wrong current password in Settings (auth.changePassword). Any other current password is accepted. */
export const MOCK_WRONG_PASSWORD = "wrong-password";

export type SessionSeed = [device: AccountSession["device"], deviceName: string, browser: string, city: string, ip: string, lastActiveHours: number, signedInHours: number];

export const SESSION_SEEDS: Record<string, SessionSeed[]> = {
  usr_monir: [
    ["desktop", "Mac", "Safari 19", "Dhaka", "103.48.16.34", -0.2, -120],
    ["phone", "iPhone", "Safari 19", "Dhaka", "37.111.204.12", -6, -400],
  ],
  usr_tanvir: [
    ["desktop", "Windows PC", "Chrome 131", "Dhaka", "103.48.16.21", 0, -26],
    ["phone", "iPhone", "Safari 19", "Dhaka", "37.111.204.9", -3, -300],
    ["tablet", "iPad", "Safari 19", "Chattogram", "103.230.105.7", -75, -500],
  ],
  usr_farhan: [
    ["desktop", "Ubuntu PC", "Firefox 133", "Dhaka", "103.48.16.40", 0, -50],
    ["phone", "Android phone", "Chrome 131", "Dhaka", "37.111.198.33", -1.5, -200],
  ],
  usr_rafi: [["desktop", "Windows PC", "Edge 131", "Dhaka", "103.48.16.55", -0.5, -30]],
  usr_sadia: [["desktop", "Windows PC", "Chrome 131", "Dhaka", "103.48.16.61", -2, -48]],
  usr_ayesha: [
    ["desktop", "Mac", "Chrome 131", "Gazipur", "103.112.52.8", -1, -80],
    ["phone", "Android phone", "Chrome 131", "Gazipur", "37.111.200.14", -9, -260],
  ],
  usr_tahmina: [["desktop", "Windows PC", "Chrome 131", "Gazipur", "103.112.52.11", -4, -90]],
  usr_nadia: [["phone", "Android phone", "Chrome 131", "Gazipur", "37.111.200.20", -0.3, -150]],
  usr_misbah: [
    ["desktop", "Windows PC", "Chrome 131", "Dhaka", "103.48.16.70", 0, -28],
    ["phone", "Android phone", "Chrome 131", "Dhaka", "37.111.198.71", -5, -210],
  ],
  usr_imran: [["desktop", "Ubuntu PC", "Chrome 131", "Dhaka", "103.48.16.72", -20, -30]],
  usr_karim: [["desktop", "Mac", "Safari 19", "Dhaka", "103.48.16.80", -27, -240]],
};

export function sessionId(personId: string, n: number): string {
  return `ses_${personId.replace(/^usr_/, "")}_${n}`;
}

/** The session the mock treats as "this device" for a viewer. */
export function currentSessionId(personId: string): string {
  return sessionId(personId, 1);
}

export function defaultPrefs(): NotificationPrefRow[] {
  const on = { state: "on" } as const;
  const na = { state: "unavailable" } as const;
  return [
    { event: "messages", label: "Messages and mentions", description: "Direct messages, @mentions, @everyone and thread replies", inApp: on, email: na, push: on },
    { event: "meeting_changes", label: "Meeting invites and changes", description: "Invites, changes and cancellations", inApp: on, email: on, push: on },
    { event: "meeting_soon", label: "Meeting starting soon", description: "15 minutes before a meeting you are invited to", inApp: na, email: na, push: on },
    { event: "cards", label: "Cards", description: "Assigned to you, due soon or overdue", inApp: on, email: na, push: on },
    { event: "logbook_missing", label: "Log Book missing", description: "Friday 10:00 reminder when a week is not logged", inApp: { state: "always", note: "Shown at sign-in" }, email: on, push: na },
    { event: "expense_submitted", label: "Expense requests to review", description: "When someone submits a request", inApp: on, email: na, push: on },
    { event: "expense_decided", label: "Your expense requests", description: "Approved, rejected or paid", inApp: on, email: on, push: on },
    { event: "fund_deadlines", label: "Funding call deadlines", description: "7 days and 1 day before a call you own or work on closes", inApp: on, email: on, push: on },
    { event: "leave", label: "Leave", description: "Requests to decide, decisions on your leave and cancellations", inApp: on, email: on, push: on },
    { event: "document_issued", label: "Documents issued to you", description: "Letters and certificates from the Document Hub", inApp: on, email: on, push: na },
    { event: "document_expiry", label: "Documents expiring", description: "30 days and 7 days before an organisation file or document expires", inApp: on, email: on, push: on },
    { event: "password_reset_requested", label: "Password reset requests", description: "When someone asks a Superadmin for a reset", inApp: on, email: na, push: on },
    { event: "new_device_sign_in", label: "Sign-in from a new device", description: "An email each time your account is used on a new device", inApp: na, email: { state: "always", note: "Kept on for security" }, push: na },
  ];
}

/** Rows that apply to this person: some events only reach Superadmins, and the CEO has no Log Book. */
export function prefsApplyTo(row: NotificationPrefRow, who: Person): boolean {
  if (row.event === "expense_submitted" || row.event === "password_reset_requested" || row.event === "document_expiry") return who.level === "superadmin";
  if (row.event === "logbook_missing") return !who.logBookExempt;
  return true;
}

export function seed(): PeopleState {
  const roles: Role[] = [...Object.values(fixtureRoles)].map((r) => ({ ...r }));
  const sessions: PeopleState["sessions"] = [];
  for (const [personId, seeds] of Object.entries(SESSION_SEEDS)) {
    seeds.forEach(([device, deviceName, browser, city, ip, last, signedIn], i) => {
      sessions.push({ id: sessionId(personId, i + 1), personId, device, deviceName, browser, city, ip, lastActiveAt: hoursFromNow(last), signedInAt: hoursFromNow(signedIn) });
    });
  }
  const people: StoredPerson[] = fixturePeople.map((p) => {
    const own = sessions.filter((s) => s.personId === p.id);
    const latest = own.map((s) => s.lastActiveAt).sort().at(-1);
    return {
      ...structuredClone(p),
      lastActiveAt: latest ?? (p.status === "deactivated" ? hoursFromNow(-175) : null),
      invitedAt: p.status === "invited" ? hoursFromNow(-26) : p.joinedAt,
      deactivatedAt: p.status === "deactivated" ? hoursFromNow(-170) : undefined,
      sessionCount: own.length,
      passkeyCount: 0,
      everSignedIn: p.status !== "invited",
    };
  });
  const security = new Map<string, StoredSecurity>();
  for (const p of people) {
    security.set(p.id, {
      methods: p.twoFactorEnabled ? (p.level === "member" ? ["app"] : ["app", "email"]) : [],
      recoveryCodesLeft: p.twoFactorEnabled ? 8 : 0,
      passwordChangedAt: p.everSignedIn ? hoursFromNow(-24 * 41) : null,
    });
  }
  return { people, roles, sessions, prefs: new Map(), appearance: new Map(), pushDevices: new Set(), security };
}

export let state: PeopleState = seed();

/** For tests: back to the fixtures. */
export function resetPeopleMock(): void {
  state = seed();
  resetOffboardingMock();
  resetSignatureMock();
}
