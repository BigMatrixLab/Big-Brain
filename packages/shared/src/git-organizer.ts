/**
 * Who uses the Git Organizer: Admins and Superadmins by default, and anyone a Superadmin gives it to. A Superadmin
 * can also take it from anyone, Admins and other Superadmins included. `access` is that choice; empty means default.
 */
export function canUseGitOrganizer(level: "member" | "admin" | "superadmin", access: boolean | null | undefined): boolean {
  return access ?? level !== "member";
}
