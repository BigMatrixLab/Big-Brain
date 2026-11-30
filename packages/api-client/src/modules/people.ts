import { DEFAULT_ACCENTS, FUI_ACCENTS, STANDARD_ACCENTS } from "@big-brain/types";
import type {
  AccountSession,
  AppearanceInput,
  AppearancePrefs,
  Entity,
  EntityId,
  InviteInput,
  Level,
  NotificationChannel,
  NotificationPrefChange,
  NotificationPrefRow,
  PeopleQuery,
  Person,
  PersonAccount,
  PersonRef,
  ProfileUpdate,
  PushSubscriptionInput,
  Role,
  RoleInput,
  RoleSummary,
  SecurityOverview,
} from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { entities, hoursFromNow, people as fixturePeople, roles as fixtureRoles } from "../mock/fixtures";
import { getMockSettings } from "../mock/scenario";
import { conflict, invalid, mockList, mockRead, mockShellRead, mockWrite, newId, notFound, nowIso, viewer as fixtureViewer } from "../mock/transport";
import { ApiError } from "../errors";
import { recordAudit } from "./audit";
import { httpOffboarding, mockOffboarding, mockRunScheduledDeactivations, resetOffboardingMock, type OffboardingApi } from "./people-offboarding";
import { httpPeopleHub, mockPeopleHub, type PeopleHubApi, type PeopleMockInternals } from "./people-hub";

export interface PeopleApi extends PeopleHubApi, OffboardingApi {
  // ----- Directory (every signed-in person) -----
  /** The signed-in person. */
  me(): Promise<Person>;
  /** Everyone, for pickers and the directory. */
  list(): Promise<Person[]>;
  get(id: string): Promise<Person>;
  entities(): Promise<Entity[]>;
  /** Every role with its colour and how many people hold it. */
  roles(): Promise<RoleSummary[]>;

  // ----- Own profile and settings -----
  updateProfile(update: ProfileUpdate): Promise<Person>;
  /** Sets or removes (null) the profile photo. PNG, JPG or WebP up to 2 MB. */
  setAvatar(file: Blob | null): Promise<Person>;
  appearance(): Promise<AppearancePrefs>;
  saveAppearance(prefs: AppearanceInput): Promise<AppearancePrefs>;
  notificationPrefs(): Promise<NotificationPrefRow[]>;
  setNotificationPrefs(changes: NotificationPrefChange[]): Promise<NotificationPrefRow[]>;
  /** Registers this browser for Web Push. */
  registerPushSubscription(subscription: PushSubscriptionInput): Promise<void>;
  /**
   * Password and 2FA status for Settings. Read only: password changes, 2FA setup
   * and recovery codes go through `auth` (Better Auth, /api/auth/*).
   */
  security(): Promise<SecurityOverview>;

  // ----- Sessions -----
  /** Own sessions, or someone else's (Superadmin). Current session first. */
  sessions(personId?: string): Promise<AccountSession[]>;
  /** Signs out one session. Someone else's needs Superadmin. */
  revokeSession(sessionId: string): Promise<void>;
  /** Signs out every own session except this one. Returns how many ended. */
  revokeOtherSessions(): Promise<number>;
  /** Force logout: ends every session of this person (Superadmin). Returns how many ended. */
  revokeAllSessions(personId: string): Promise<number>;

  // ----- Accounts (Admins read, Superadmins change) -----
  /** People with account details. Admin and Superadmin. */
  accounts(query?: PeopleQuery): Promise<PersonAccount[]>;
  account(id: string): Promise<PersonAccount>;
  invite(input: InviteInput): Promise<PersonAccount>;
  resendInvite(id: string): Promise<PersonAccount>;
  /** Withdraws an invite that was not accepted yet (Undo after inviting). Kept in the audit log. */
  revokeInvite(id: string): Promise<void>;
  setRole(id: string, roleId: string): Promise<PersonAccount>;
  setLevel(id: string, level: Level): Promise<PersonAccount>;
  setEntities(id: string, entityIds: EntityId[]): Promise<PersonAccount>;
  /** Emails a one-time temporary password. The Superadmin never sees it. */
  resetPassword(id: string): Promise<{ emailedTo: string }>;
  resetTwoFactor(id: string): Promise<PersonAccount>;
  /** Never deletes: the account stops working and every session ends. */
  deactivate(id: string): Promise<PersonAccount>;
  reactivate(id: string): Promise<PersonAccount>;

  // ----- Roles (Superadmin) -----
  createRole(input: RoleInput): Promise<RoleSummary>;
  updateRole(id: string, input: RoleInput): Promise<RoleSummary>;
}

// =====================================================================
// Mock
// =====================================================================

interface StoredPerson extends PersonAccount {
  /** Signed in at least once, so reactivation returns them to Active rather than Invited. */
  everSignedIn: boolean;
  /** Soft delete for withdrawn invites. */
  deletedAt?: string;
}

interface StoredSecurity {
  methods: SecurityOverview["methods"];
  recoveryCodesLeft: number;
  passwordChangedAt: string | null;
}

interface PeopleState {
  people: StoredPerson[];
  roles: Role[];
  sessions: Array<Omit<AccountSession, "current">>;
  prefs: Map<string, NotificationPrefRow[]>;
  appearance: Map<string, AppearancePrefs>;
  security: Map<string, StoredSecurity>;
}

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };
const LEVELS: Level[] = ["member", "admin", "superadmin"];
const LEVEL_WORD: Record<Level, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };
const ENTITY_IDS: EntityId[] = ["solutions", "lab"];
const HEX = /^#[0-9a-f]{6}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ()-]{7,20}$/;
/** The mock's way to show a wrong current password in Settings (auth.changePassword). Any other current password is accepted. */
export const MOCK_WRONG_PASSWORD = "wrong-password";

type SessionSeed = [device: AccountSession["device"], deviceName: string, browser: string, city: string, ip: string, lastActiveHours: number, signedInHours: number];

const SESSION_SEEDS: Record<string, SessionSeed[]> = {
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

function sessionId(personId: string, n: number): string {
  return `ses_${personId.replace(/^usr_/, "")}_${n}`;
}

/** The session the mock treats as "this device" for a viewer. */
function currentSessionId(personId: string): string {
  return sessionId(personId, 1);
}

function defaultPrefs(): NotificationPrefRow[] {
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
    { event: "password_reset_requested", label: "Password reset requests", description: "When someone asks a Superadmin for a reset", inApp: on, email: na, push: on },
    { event: "new_device_sign_in", label: "Sign-in from a new device", description: "An email each time your account is used on a new device", inApp: na, email: { state: "always", note: "Kept on for security" }, push: na },
  ];
}

/** Rows that apply to this person: some events only reach Superadmins, and the CEO has no Log Book. */
function prefsApplyTo(row: NotificationPrefRow, who: Person): boolean {
  if (row.event === "expense_submitted" || row.event === "password_reset_requested") return who.level === "superadmin";
  if (row.event === "logbook_missing") return !who.logBookExempt;
  return true;
}

function seed(): PeopleState {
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
  return { people, roles, sessions, prefs: new Map(), appearance: new Map(), security };
}

let state: PeopleState = seed();

/** For tests: back to the fixtures. */
export function resetPeopleMock(): void {
  state = seed();
  resetOffboardingMock();
}

// ---------- Helpers ----------

function live(): StoredPerson[] {
  return state.people.filter((p) => !p.deletedAt);
}

function me(): StoredPerson {
  const { viewerId } = getMockSettings();
  return live().find((p) => p.id === viewerId) ?? live().find((p) => p.id === fixtureViewer().id) ?? (live()[0] as StoredPerson);
}

function need(min: Level, message: string): StoredPerson {
  const who = me();
  if (RANK[who.level] < RANK[min]) throw new ApiError("forbidden", message, 403);
  return who;
}

const superadminOnly = (message: string) => need("superadmin", message);

function ref(p: Person): PersonRef {
  return { id: p.id, name: p.name, role: p.role, avatarUrl: p.avatarUrl };
}

function find(id: string): StoredPerson {
  return live().find((p) => p.id === id) ?? notFound("That person");
}

function findRole(id: string): Role {
  return state.roles.find((r) => r.id === id) ?? invalid("Choose a role from the list.", { field: "roleId" });
}

function toAccount(p: StoredPerson): PersonAccount {
  const { everSignedIn: _ever, deletedAt: _deleted, ...account } = p;
  void _ever;
  void _deleted;
  return { ...account, sessionCount: state.sessions.filter((s) => s.personId === p.id).length };
}

function toPerson(p: StoredPerson): Person {
  const { lastActiveAt: _a, invitedAt: _b, deactivatedAt: _c, sessionCount: _d, everSignedIn: _e, deletedAt: _f, ...person } = p;
  void [_a, _b, _c, _d, _e, _f];
  return person;
}

function audit(target: StoredPerson, action: Parameters<typeof recordAudit>[0]["action"], details: string): void {
  recordAudit({ actor: ref(me()), action, target: { type: "person", id: target.id, label: target.name }, details });
}

function activeSuperadmins(): StoredPerson[] {
  return live().filter((p) => p.level === "superadmin" && p.status === "active");
}

/** The last active Superadmin cannot lose that level or be deactivated (feature plan, Roles & Permissions). */
function guardLastSuperadmin(target: StoredPerson): void {
  if (target.level === "superadmin" && target.status === "active" && activeSuperadmins().length <= 1) {
    conflict(`${target.name} is the last Superadmin. Make someone else a Superadmin first, so Big-Matrix Ops is never locked.`);
  }
}

function entityWords(ids: EntityId[]): string {
  const names = ids.map((id) => entities.find((e) => e.id === id)?.name ?? id);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "No entity");
}

function checkEntities(ids: EntityId[]): EntityId[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  if (unique.some((id) => !ENTITY_IDS.includes(id))) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  return ENTITY_IDS.filter((id) => unique.includes(id));
}

function checkLevel(level: Level): Level {
  if (!LEVELS.includes(level)) invalid("Choose Member, Admin or Superadmin.", { field: "level" });
  return level;
}

function endSessions(personId: string, keep?: string): number {
  const before = state.sessions.length;
  state.sessions = state.sessions.filter((s) => s.personId !== personId || s.id === keep);
  return before - state.sessions.length;
}

function sessionWords(s: Pick<AccountSession, "browser" | "deviceName">): string {
  return `${s.browser.replace(/\s+[\d.]+$/, "")} on ${s.deviceName}`;
}

function matches(p: StoredPerson, query: PeopleQuery): boolean {
  const q = query.q?.trim().toLowerCase();
  if (q && ![p.name, p.email, p.title ?? "", p.role.name].some((v) => v.toLowerCase().includes(q))) return false;
  if (query.roleId && p.role.id !== query.roleId) return false;
  if (query.level && p.level !== query.level) return false;
  if (query.entityId && !p.entityIds.includes(query.entityId)) return false;
  if (query.status && p.status !== query.status) return false;
  return true;
}

function roleSummary(role: Role): RoleSummary {
  return { ...role, peopleCount: live().filter((p) => p.role.id === role.id && p.status !== "deactivated").length };
}

function checkRoleInput(input: RoleInput, ignoreId?: string): RoleInput {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) invalid("Enter a role name, such as Data Analyst.", { field: "name" });
  if (name.length > 40) invalid("Keep the role name to 40 characters or fewer.", { field: "name" });
  if (state.roles.some((r) => r.id !== ignoreId && r.name.toLowerCase() === name.toLowerCase())) {
    conflict(`There is already a role called ${name}. Choose another name.`);
  }
  if (!HEX.test(input.color)) invalid("Enter the colour as a hex code, such as #0e7490.", { field: "color" });
  return { name, color: input.color.toLowerCase(), defaultLevel: checkLevel(input.defaultLevel) };
}

function prefsFor(who: StoredPerson): NotificationPrefRow[] {
  const stored = state.prefs.get(who.id) ?? defaultPrefs();
  state.prefs.set(who.id, stored);
  return stored.filter((row) => prefsApplyTo(row, who));
}

function securityFor(who: StoredPerson): StoredSecurity {
  const stored = state.security.get(who.id) ?? { methods: [], recoveryCodesLeft: 0, passwordChangedAt: null };
  state.security.set(who.id, stored);
  return stored;
}

function recoveryCode(): string {
  const part = () => Math.random().toString(36).slice(2, 6).padEnd(4, "7");
  return `${part()}-${part()}`;
}

function objectUrl(file: Blob): string {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") return URL.createObjectURL(file);
  return `blob:mock-avatar-${newId("img")}`;
}

// ---------- Mock API ----------

/** Mock side of auth.changePassword from Settings: the security summary shows the new date. */
export function mockOwnPasswordChanged(): void {
  const who = me();
  securityFor(who).passwordChangedAt = nowIso();
  audit(who, "account.password_changed", "Changed their own password");
}

/** Mock side of auth.regenerateRecoveryCodes: the security summary counts the new codes. */
export function mockRegenerateRecoveryCodes(): string[] {
  const who = me();
  if (!who.twoFactorEnabled) conflict("Set up 2FA first. Recovery codes come with it.");
  const codes = Array.from({ length: 10 }, recoveryCode);
  securityFor(who).recoveryCodesLeft = codes.length;
  audit(who, "account.recovery_codes_regenerated", "Old codes stopped working");
  return codes;
}

/** What the person hub and offboarding mocks borrow from this module's state. */
function hubInternals(): PeopleMockInternals {
  return {
    me: () => me(),
    find: (id) => toPerson(find(id)),
    toAccount: (id) => toAccount(find(id)),
    patch: (id, fields, details) => {
      const p = find(id);
      if (fields.name !== undefined) p.name = fields.name;
      if (fields.title !== undefined) p.title = fields.title ?? undefined;
      if (fields.phone !== undefined) p.phone = fields.phone ?? undefined;
      if (fields.avatarUrl !== undefined) p.avatarUrl = fields.avatarUrl ?? undefined;
      audit(p, "person.profile_edited", details);
    },
    objectUrl,
    guardLastSuperadmin: (id) => guardLastSuperadmin(find(id)),
    deactivate: (id, action, details) => {
      const p = find(id);
      p.status = "deactivated";
      p.deactivatedAt = nowIso();
      p.deactivateOn = undefined;
      endSessions(id);
      audit(p, action, details);
    },
    schedule: (id, on, action, details) => {
      const p = find(id);
      p.deactivateOn = on ?? undefined;
      audit(p, action, details);
    },
    scheduled: () => live().filter((p) => p.deactivateOn && p.status !== "deactivated").map((p) => ({ id: p.id, on: p.deactivateOn as string })),
  };
}

/** Mock of the scheduled-deactivations job, for tests and demos: deactivates people whose last working day has come. */
export function mockRunScheduledDeactivationsNow(now?: Date): number {
  return mockRunScheduledDeactivations(hubInternals(), now);
}

export function mockPeopleApi(): PeopleApi {
  return {
    ...mockPeopleHub(hubInternals()),
    ...mockOffboarding(hubInternals()),
    me: () => mockShellRead(() => toPerson(me())),
    list: () => mockList(() => live().map(toPerson), () => []),
    get: (id) => mockRead(() => toPerson(find(id))),
    entities: () => mockList(() => entities, () => []),
    roles: () => mockList(() => state.roles.map(roleSummary), () => []),

    updateProfile: (update) =>
      mockWrite(() => {
        const who = me();
        if (update.name !== undefined) {
          const name = update.name.trim().replace(/\s+/g, " ");
          if (!name) invalid("Enter your name as you want colleagues to see it.", { field: "name" });
          if (name.length > 80) invalid("Keep your name to 80 characters or fewer.", { field: "name" });
          who.name = name;
        }
        if (update.phone !== undefined) {
          const phone = update.phone.trim();
          if (phone && !PHONE.test(phone)) invalid("Enter a phone number with digits only, such as +880 1712 345678.", { field: "phone" });
          who.phone = phone || undefined;
        }
        if (update.title !== undefined) {
          const title = update.title.trim();
          if (title.length > 80) invalid("Keep your title to 80 characters or fewer.", { field: "title" });
          who.title = title || undefined;
        }
        return toPerson(who);
      }),

    setAvatar: (file) =>
      mockWrite(() => {
        const who = me();
        if (file === null) {
          who.avatarUrl = undefined;
          return toPerson(who);
        }
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) invalid("Choose a PNG, JPG or WebP photo.", { field: "avatar" });
        if (file.size > 2 * 1024 * 1024) invalid("Choose a photo under 2 MB.", { field: "avatar" });
        who.avatarUrl = objectUrl(file);
        return toPerson(who);
      }),

    appearance: () =>
      mockRead(() => state.appearance.get(me().id) ?? { theme: "standard", mode: "auto", accent: { ...DEFAULT_ACCENTS }, sounds: false }),

    saveAppearance: (prefs) =>
      mockWrite(() => {
        if (prefs.theme !== "standard" && prefs.theme !== "fui") invalid("Choose Standard or FUI.", { field: "theme" });
        if (!["auto", "light", "dark"].includes(prefs.mode)) invalid("Choose Auto, Light or Dark.", { field: "mode" });
        const before = state.appearance.get(me().id)?.accent ?? DEFAULT_ACCENTS;
        const accent = prefs.accent ?? before;
        if (!(STANDARD_ACCENTS as readonly string[]).includes(accent.standard)) invalid("Choose one of the Standard colours.", { field: "accent" });
        if (!(FUI_ACCENTS as readonly string[]).includes(accent.fui)) invalid("Choose one of the FUI colours.", { field: "accent" });
        const saved: AppearancePrefs = { theme: prefs.theme, mode: prefs.mode, accent: { standard: accent.standard, fui: accent.fui }, sounds: Boolean(prefs.sounds) };
        state.appearance.set(me().id, saved);
        return saved;
      }),

    notificationPrefs: () => mockRead(() => prefsFor(me())),

    setNotificationPrefs: (changes) =>
      mockWrite(() => {
        const who = me();
        const rows = prefsFor(who);
        const channels: NotificationChannel[] = ["inApp", "email", "push"];
        for (const change of changes) {
          const row = rows.find((r) => r.event === change.event) ?? invalid("That notification setting does not exist.");
          if (!channels.includes(change.channel)) invalid("That notification setting does not exist.");
          const cell = row[change.channel];
          if (cell.state !== "on" && cell.state !== "off") invalid(`${row.label} cannot be changed for this channel.`);
          row[change.channel] = { state: change.enabled ? "on" : "off" };
        }
        return prefsFor(who);
      }),

    registerPushSubscription: (subscription) =>
      mockWrite(() => {
        if (!subscription.endpoint) invalid("The browser did not return a push address. Try again.");
      }),

    security: () =>
      mockRead(() => {
        const who = me();
        const sec = securityFor(who);
        return {
          twoFactorEnabled: who.twoFactorEnabled,
          twoFactorRequired: who.level !== "member",
          methods: who.twoFactorEnabled ? sec.methods : [],
          recoveryCodesLeft: who.twoFactorEnabled ? sec.recoveryCodesLeft : 0,
          passwordChangedAt: sec.passwordChangedAt,
        };
      }),

    sessions: (personId) =>
      mockList(
        () => {
          const who = me();
          const target = personId ?? who.id;
          if (target !== who.id) superadminOnly("Only Superadmins can see other people's sessions.");
          find(target);
          const current = currentSessionId(who.id);
          return state.sessions
            .filter((s) => s.personId === target)
            .map((s) => ({ ...s, current: s.id === current }))
            .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt.localeCompare(a.lastActiveAt));
        },
        () => {
          if (personId && personId !== me().id) superadminOnly("Only Superadmins can see other people's sessions.");
          return [];
        },
      ),

    revokeSession: (id) =>
      mockWrite(() => {
        const who = me();
        const session = state.sessions.find((s) => s.id === id) ?? notFound("That session");
        if (session.personId !== who.id) superadminOnly("Only Superadmins can sign out other people's sessions.");
        if (session.id === currentSessionId(who.id)) conflict("This is the session you are using. Use Sign out in the account menu instead.");
        state.sessions = state.sessions.filter((s) => s.id !== id);
        audit(find(session.personId), "session.revoked", `Signed out ${sessionWords(session)}`);
      }),

    revokeOtherSessions: () =>
      mockWrite(() => {
        const who = me();
        const ended = endSessions(who.id, currentSessionId(who.id));
        if (ended > 0) audit(who, "session.revoked_all", `Signed out of ${ended} other ${ended === 1 ? "session" : "sessions"}`);
        return ended;
      }),

    revokeAllSessions: (personId) =>
      mockWrite(() => {
        const who = superadminOnly("Only Superadmins can sign people out.");
        const target = find(personId);
        if (target.id === who.id) conflict("To sign yourself out elsewhere, use Sign out of all other sessions in Settings.");
        const ended = endSessions(target.id);
        audit(target, "session.revoked_all", `Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}`);
        return ended;
      }),

    accounts: (query = {}) =>
      mockList(
        () => {
          need("admin", "Only Admins and Superadmins can see the people list.");
          return live()
            .filter((p) => matches(p, query))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(toAccount);
        },
        () => {
          need("admin", "Only Admins and Superadmins can see the people list.");
          return [];
        },
      ),

    account: (id) =>
      mockRead(() => {
        need("admin", "Only Admins and Superadmins can open people's accounts.");
        return toAccount(find(id));
      }),

    invite: (input) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can invite people.");
        const name = input.name.trim().replace(/\s+/g, " ");
        const email = input.email.trim().toLowerCase();
        if (!name) invalid("Enter the person's full name.", { field: "name" });
        if (!EMAIL.test(email)) invalid("Enter a work email, such as name@big-matrix.com.", { field: "email" });
        if (live().some((p) => p.email.toLowerCase() === email)) conflict(`${email} already has an account. Open it from the People list instead.`);
        const role = findRole(input.roleId);
        const level = checkLevel(input.level);
        const entityIds = checkEntities(input.entityIds);
        const now = nowIso();
        const person: StoredPerson = {
          id: newId("usr"),
          name,
          email,
          role,
          level,
          entityIds,
          status: "invited",
          logBookExempt: false,
          twoFactorEnabled: false,
          joinedAt: now,
          invitedAt: now,
          lastActiveAt: null,
          sessionCount: 0,
          everSignedIn: false,
        };
        state.people.push(person);
        audit(person, "person.invited", `${role.name}, ${LEVEL_WORD[level]}, ${entityWords(entityIds)}`);
        return toAccount(person);
      }),

    resendInvite: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can send invites.");
        const target = find(id);
        if (target.status !== "invited") conflict(`${target.name} has already finished setup, so there is no invite to send.`);
        target.invitedAt = nowIso();
        audit(target, "person.invite_resent", "Invite email sent again");
        return toAccount(target);
      }),

    revokeInvite: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can withdraw invites.");
        const target = find(id);
        if (target.status !== "invited" || target.everSignedIn) conflict(`${target.name} has already finished setup. Deactivate the account instead.`);
        target.deletedAt = nowIso();
        audit(target, "person.invite_revoked", "Invite withdrawn before setup");
      }),

    setRole: (id, roleId) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can change roles.");
        const target = find(id);
        const role = findRole(roleId);
        if (target.role.id !== role.id) {
          const before = target.role.name;
          target.role = { ...role };
          audit(target, "person.role_changed", `${before} to ${role.name}`);
        }
        return toAccount(target);
      }),

    setLevel: (id, level) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can change permission levels.");
        const target = find(id);
        checkLevel(level);
        if (target.level !== level) {
          if (level !== "superadmin") guardLastSuperadmin(target);
          const before = target.level;
          target.level = level;
          const twoFactorNote = level !== "member" && !target.twoFactorEnabled ? ". 2FA required at next sign-in" : "";
          audit(target, "person.level_changed", `${LEVEL_WORD[before]} to ${LEVEL_WORD[level]}${twoFactorNote}`);
        }
        return toAccount(target);
      }),

    setEntities: (id, entityIds) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can change which entities someone belongs to.");
        const target = find(id);
        const next = checkEntities(entityIds);
        if (next.join() !== target.entityIds.join()) {
          const before = entityWords(target.entityIds);
          target.entityIds = next;
          audit(target, "person.entities_changed", `${before} to ${entityWords(next)}`);
        }
        return toAccount(target);
      }),

    resetPassword: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can reset passwords.");
        const target = find(id);
        if (target.status === "invited") conflict(`${target.name} has not finished setup yet. Resend the invite instead.`);
        if (target.status === "deactivated") conflict(`${target.name}'s account is deactivated. Reactivate it first.`);
        audit(target, "person.password_reset", "Temporary password emailed. Works once, expires in 24 hours");
        return { emailedTo: target.email };
      }),

    resetTwoFactor: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can reset 2FA.");
        const target = find(id);
        if (!target.twoFactorEnabled) conflict(`${target.name} does not have 2FA turned on, so there is nothing to reset.`);
        target.twoFactorEnabled = false;
        const sec = securityFor(target);
        sec.methods = [];
        sec.recoveryCodesLeft = 0;
        const note = target.level === "member" ? "2FA cleared" : "2FA cleared. Must set it up again at next sign-in";
        audit(target, "person.two_factor_reset", note);
        return toAccount(target);
      }),

    deactivate: (id) =>
      mockWrite(() => {
        const who = superadminOnly("Only Superadmins can deactivate accounts.");
        const target = find(id);
        if (target.id === who.id) conflict("You cannot deactivate your own account. Ask another Superadmin.");
        if (target.status === "deactivated") return toAccount(target);
        guardLastSuperadmin(target);
        target.status = "deactivated";
        target.deactivatedAt = nowIso();
        target.deactivateOn = undefined;
        const ended = endSessions(target.id);
        audit(target, "person.deactivated", ended > 0 ? `Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}` : "No active sessions");
        return toAccount(target);
      }),

    reactivate: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can reactivate accounts.");
        const target = find(id);
        if (target.status !== "deactivated") return toAccount(target);
        target.status = target.everSignedIn ? "active" : "invited";
        target.deactivatedAt = undefined;
        audit(target, "person.reactivated", target.status === "active" ? "Can sign in again" : "Invite can be used again");
        return toAccount(target);
      }),

    createRole: (input) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can create roles.");
        const clean = checkRoleInput(input);
        const slug = clean.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        const role: Role = { id: state.roles.some((r) => r.id === `role_${slug}`) ? newId("role") : `role_${slug}`, ...clean };
        state.roles.push(role);
        recordAudit({ actor: ref(me()), action: "role.created", target: { type: "role", id: role.id, label: role.name }, details: `Default level ${LEVEL_WORD[role.defaultLevel]}` });
        return roleSummary(role);
      }),

    updateRole: (id, input) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can change roles.");
        const role = state.roles.find((r) => r.id === id) ?? notFound("That role");
        const clean = checkRoleInput(input, id);
        const changes: string[] = [];
        if (clean.name !== role.name) changes.push(`Renamed from ${role.name}`);
        if (clean.color !== role.color.toLowerCase()) changes.push("Colour changed");
        if (clean.defaultLevel !== role.defaultLevel) changes.push(`Default level ${LEVEL_WORD[role.defaultLevel]} to ${LEVEL_WORD[clean.defaultLevel]}`);
        Object.assign(role, clean);
        for (const p of state.people) if (p.role.id === id) p.role = { ...role };
        if (changes.length > 0) {
          recordAudit({ actor: ref(me()), action: "role.updated", target: { type: "role", id: role.id, label: role.name }, details: changes.join(". ") });
        }
        return roleSummary(role);
      }),
  };
}

// =====================================================================
// HTTP
// =====================================================================

export function httpPeopleApi(http: Http): PeopleApi {
  const user = (id: string) => `/v1/users/${encodeURIComponent(id)}`;
  return {
    ...httpPeopleHub(http),
    ...httpOffboarding(http),
    me: () => http.get("/v1/me"),
    list: () => http.get("/v1/people"),
    get: (id) => http.get(`/v1/people/${encodeURIComponent(id)}`),
    entities: () => http.get("/v1/entities"),
    roles: () => http.get("/v1/roles"),

    updateProfile: (update) => http.patch("/v1/me", update),
    setAvatar: async (file) => {
      if (file === null) return http.delete("/v1/me/avatar");
      // The API returns a short-lived signed R2 URL; the photo goes straight to R2, then the profile points at it.
      const { uploadUrl, fileId } = await http.post<{ uploadUrl: string; fileId: string }>("/v1/me/avatar/upload-url", { type: file.type, size: file.size });
      const response = await globalThis.fetch(uploadUrl, { method: "PUT", body: file, headers: { "content-type": file.type } }).catch(() => null);
      if (!response?.ok) throw new ApiError("network_error", "The photo did not upload. Check your connection and try again.", 0);
      return http.put("/v1/me/avatar", { fileId });
    },
    appearance: () => http.get("/v1/me/appearance"),
    saveAppearance: (prefs) => http.put("/v1/me/appearance", prefs),
    notificationPrefs: () => http.get("/v1/me/notification-preferences"),
    setNotificationPrefs: (changes) => http.patch("/v1/me/notification-preferences", { changes }),
    registerPushSubscription: (subscription) => http.post("/v1/me/push-subscriptions", subscription),
    security: () => http.get("/v1/me/security"),

    sessions: (personId) => http.get(personId ? `${user(personId)}/sessions` : "/v1/me/sessions"),
    revokeSession: (id) => http.delete(`/v1/sessions/${encodeURIComponent(id)}`),
    revokeOtherSessions: async () => (await http.post<{ ended: number }>("/v1/me/sessions/revoke-others")).ended,
    revokeAllSessions: async (personId) => (await http.post<{ ended: number }>(`${user(personId)}/sessions/revoke`)).ended,

    accounts: (query = {}) => http.get(`/v1/users${qs({ ...query })}`),
    account: (id) => http.get(user(id)),
    invite: (input) => http.post("/v1/invites", input),
    resendInvite: (id) => http.post(`/v1/invites/${encodeURIComponent(id)}/resend`),
    revokeInvite: (id) => http.delete(`/v1/invites/${encodeURIComponent(id)}`),
    setRole: (id, roleId) => http.patch(`${user(id)}/role`, { roleId }),
    setLevel: (id, level) => http.patch(`${user(id)}/role`, { level }),
    setEntities: (id, entityIds) => http.patch(`${user(id)}/entities`, { entityIds }),
    resetPassword: (id) => http.post(`${user(id)}/reset-password`),
    resetTwoFactor: (id) => http.post(`${user(id)}/reset-2fa`),
    deactivate: (id) => http.post(`${user(id)}/deactivate`),
    reactivate: (id) => http.post(`${user(id)}/reactivate`),

    createRole: (input) => http.post("/v1/roles", input),
    updateRole: (id, input) => http.patch(`/v1/roles/${encodeURIComponent(id)}`, input),
  };
}
