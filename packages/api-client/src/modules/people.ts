import type { MySignature, AccountSession, AppearanceInput, CompleteSetupInput, AppearancePrefs, Entity, EntityId, InviteInput, Level, NotificationPrefChange, NotificationPrefRow, PeopleQuery, Person, PersonAccount, ProfileUpdate, PushSubscriptionInput, RoleInput, RoleSummary, SecurityOverview } from "@big-brain/types";
import type { Http, UploadProgress } from "../http";
import { qs } from "../http";
import { entities } from "../mock/fixtures";
import { ApiError } from "../errors";
import { httpOffboarding, type OffboardingApi } from "./people-offboarding";
import { httpPeopleHub, type PeopleHubApi } from "./people-hub";
import { sessionId } from "./people-mock-data";
import { me } from "./people-mock-helpers";

export { MOCK_WRONG_PASSWORD, resetPeopleMock } from "./people-mock-data";
export { mockOwnPasswordChanged, mockRegenerateRecoveryCodes, mockRunScheduledDeactivationsNow, mockPeopleApi } from "./people-mock";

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
  /** A Superadmin changes their own sign-in email. Everyone else sees it view only (403). 409 when another account uses it. */
  changeEmail(email: string): Promise<Person>;
  /** Sets or removes (null) the profile photo. PNG, JPG or WebP up to 2 MB. `onProgress` reports the upload, 0 to 100. */
  setAvatar(file: Blob | null, onProgress?: UploadProgress): Promise<Person>;
  /** Superadmin: my signature image (a file id, or null). Others get 403. */
  mySignature(): Promise<MySignature>;
  /** Superadmin: sets (File) or removes (null) my signature. PNG, JPG or WebP under 1 MB. */
  setMySignature(file: File | null): Promise<MySignature>;
  appearance(): Promise<AppearancePrefs>;
  saveAppearance(prefs: AppearanceInput): Promise<AppearancePrefs>;
  notificationPrefs(): Promise<NotificationPrefRow[]>;
  setNotificationPrefs(changes: NotificationPrefChange[]): Promise<NotificationPrefRow[]>;
  /** Registers this browser for Web Push. */
  registerPushSubscription(subscription: PushSubscriptionInput): Promise<void>;
  /**
   * Finishes opening a new account. `on` needs a push subscription from `registerPushSubscription` (the API checks);
   * `unsupported` is for a device or browser that cannot do push at all. Returns the person without `setupPending`.
   */
  completeSetup(input: CompleteSetupInput): Promise<Person>;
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
  /** Superadmins, for a lost device: removes every passkey of that person. `conflict` when there are none. */
  removePasskeys(id: string): Promise<PersonAccount>;
  /** Never deletes: the account stops working and every session ends. */
  deactivate(id: string): Promise<PersonAccount>;
  reactivate(id: string): Promise<PersonAccount>;
  /**
   * Superadmin: deletes an account. The person is signed out and leaves every list, their details are wiped, and
   * everything that points at them (cards, expenses, Log Book, chat, history) shows "Deleted user". Not yourself,
   * and not the last Superadmin.
   */
  deletePerson(id: string): Promise<void>;

  // ----- Roles (Superadmin) -----
  createRole(input: RoleInput): Promise<RoleSummary>;
  updateRole(id: string, input: RoleInput): Promise<RoleSummary>;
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
    changeEmail: (email) => http.patch("/v1/me/email", { email }),
    setAvatar: async (file, onProgress) => {
      if (file === null) return http.delete("/v1/me/avatar");
      // The API returns a short-lived signed URL; the photo goes straight there, then the profile points at it.
      const { uploadUrl, fileId } = await http.post<{ uploadUrl: string; fileId: string }>("/v1/me/avatar/upload-url", { type: file.type, size: file.size });
      await http.putBlob(uploadUrl, file, onProgress);
      return http.put("/v1/me/avatar", { fileId });
    },
    mySignature: () => http.get("/v1/me/signature"),
    setMySignature: async (file) => {
      if (file === null) return http.delete("/v1/me/signature");
      const { uploadUrl, fileId } = await http.post<{ uploadUrl: string; fileId: string }>("/v1/me/signature/upload-url", { type: file.type, size: file.size });
      await http.putBlob(uploadUrl, file);
      return http.put("/v1/me/signature", { fileId });
    },
    appearance: () => http.get("/v1/me/appearance"),
    saveAppearance: (prefs) => http.put("/v1/me/appearance", prefs),
    notificationPrefs: () => http.get("/v1/me/notification-preferences"),
    setNotificationPrefs: (changes) => http.patch("/v1/me/notification-preferences", { changes }),
    registerPushSubscription: (subscription) => http.post("/v1/me/push-subscriptions", subscription),
    completeSetup: (input) => http.post("/v1/me/setup/complete", input),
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
    removePasskeys: (id) => http.delete(`${user(id)}/passkeys`),
    deactivate: (id) => http.post(`${user(id)}/deactivate`),
    reactivate: (id) => http.post(`${user(id)}/reactivate`),
    deletePerson: async (id) => {
      await http.delete(user(id));
    },

    createRole: (input) => http.post("/v1/roles", input),
    updateRole: (id, input) => http.patch(`/v1/roles/${encodeURIComponent(id)}`, input),
  };
}
