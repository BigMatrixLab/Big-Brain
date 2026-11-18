/** Permission levels, lowest to highest. */
export type Level = "member" | "admin" | "superadmin";

/** The two companies Big Brain serves. */
export type EntityId = "solutions" | "lab";

export interface Entity {
  id: EntityId;
  /** Short name used across the UI: "Solutions" or "Lab". */
  name: string;
  legalName: string;
}

export interface Role {
  id: string;
  name: string;
  /** Hex colour chosen by a Superadmin. The UI also shows the role name, never colour alone. */
  color: string;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  role: Role;
  level: Level;
  entityIds: EntityId[];
}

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
