/** Permission levels, lowest to highest. */
export type Level = "member" | "admin" | "superadmin";

/** The two companies Big-Matrix Ops serves. */
export type EntityId = "solutions" | "lab";

export interface Entity {
  id: EntityId;
  /** Short name used across the UI: "Company" or "Lab". */
  name: string;
  legalName: string;
}

export interface Role {
  id: string;
  name: string;
  /** Hex colour chosen by a Superadmin. The UI also shows the role name, never colour alone. */
  color: string;
  defaultLevel: Level;
}

export type PersonStatus = "active" | "invited" | "deactivated";

export interface Person {
  id: string;
  name: string;
  email: string;
  role: Role;
  level: Level;
  entityIds: EntityId[];
  status: PersonStatus;
  title?: string;
  phone?: string;
  avatarUrl?: string;
  /** The CEO is exempt from the Log Book. */
  logBookExempt: boolean;
  twoFactorEnabled: boolean;
  joinedAt: string;
  /**
   * Set (true) only for someone who accepted an invite and has not finished opening the account: turning notifications
   * on. The app sends them to /welcome/ until they do. Absent for everyone else.
   */
  setupPending?: boolean;
  /**
   * True when a Superadmin let this person use the Fund tracker (add, edit and move calls; approving stays with
   * Superadmins). Absent otherwise. Superadmins always have the Fund tracker, so it is never set for them.
   */
  fundTrackerAccess?: boolean;
  /**
   * A Superadmin's choice about the Git Organizer: true gave it, false took it away. Absent means the level's
   * default (Admins and Superadmins have it). Read it with `canUseGitOrganizer`.
   */
  gitOrganizerAccess?: boolean;
}

/** A compact reference to a person, embedded in other records. */
export type PersonRef = Pick<Person, "id" | "name" | "role" | "avatarUrl">;

/** Error codes from the shared error format in docs/07-api/README.md. */
export type ApiErrorCode =
  | "invalid_input"
  | "unauthenticated"
  | "forbidden"
  | "two_factor_required"
  | "password_change_required"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "network_error"
  | "server_error";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

/** Cursor pagination used by long lists. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  total?: number;
}
