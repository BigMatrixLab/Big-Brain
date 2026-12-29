import { mockPasskeys } from "./passkeys-mock";
import type { AccountSession, EntityId, Level, NotificationPrefRow, PeopleQuery, Person, PersonAccount, PersonRef, Role, RoleInput, RoleSummary } from "@big-brain/types";
import { entities } from "../mock/fixtures";
import { getMockSettings } from "../mock/scenario";
import { conflict, invalid, newId, notFound, viewer as fixtureViewer } from "../mock/transport";
import { ApiError } from "../errors";
import { recordAudit } from "./audit";
import { ENTITY_IDS, HEX, LEVELS, RANK, type StoredPerson, type StoredSecurity, defaultPrefs, prefsApplyTo, state } from "./people-mock-data";

// ---------- Helpers ----------

export function live(): StoredPerson[] {
  return state.people.filter((p) => !p.deletedAt);
}

export function me(): StoredPerson {
  const { viewerId } = getMockSettings();
  return live().find((p) => p.id === viewerId) ?? live().find((p) => p.id === fixtureViewer().id) ?? (live()[0] as StoredPerson);
}

export function need(min: Level, message: string): StoredPerson {
  const who = me();
  if (RANK[who.level] < RANK[min]) throw new ApiError("forbidden", message, 403);
  return who;
}

export const superadminOnly = (message: string) => need("superadmin", message);

export function ref(p: Person): PersonRef {
  return { id: p.id, name: p.name, role: p.role, avatarUrl: p.avatarUrl };
}

export function find(id: string): StoredPerson {
  return live().find((p) => p.id === id) ?? notFound("That person");
}

export function findRole(id: string): Role {
  return state.roles.find((r) => r.id === id) ?? invalid("Choose a role from the list.", { field: "roleId" });
}

export function toAccount(p: StoredPerson): PersonAccount {
  const { everSignedIn: _ever, deletedAt: _deleted, ...account } = p;
  void _ever;
  void _deleted;
  return { ...account, sessionCount: state.sessions.filter((s) => s.personId === p.id).length, passkeyCount: mockPasskeys().filter((k) => k.personId === p.id).length };
}

export function toPerson(p: StoredPerson): Person {
  const { lastActiveAt: _a, invitedAt: _b, deactivatedAt: _c, sessionCount: _d, everSignedIn: _e, deletedAt: _f, passkeyCount: _g, ...person } = p;
  void [_a, _b, _c, _d, _e, _f, _g];
  return person;
}

export function audit(target: StoredPerson, action: Parameters<typeof recordAudit>[0]["action"], details: string): void {
  recordAudit({ actor: ref(me()), action, target: { type: "person", id: target.id, label: target.name }, details });
}

export function activeSuperadmins(): StoredPerson[] {
  return live().filter((p) => p.level === "superadmin" && p.status === "active");
}

/** The last active Superadmin cannot lose that level or be deactivated (feature plan, Roles & Permissions). */
export function guardLastSuperadmin(target: StoredPerson): void {
  if (target.level === "superadmin" && target.status === "active" && activeSuperadmins().length <= 1) {
    conflict(`${target.name} is the last Superadmin. Make someone else a Superadmin first, so Big-Matrix Ops is never locked.`);
  }
}

export function entityWords(ids: EntityId[]): string {
  const names = ids.map((id) => entities.find((e) => e.id === id)?.name ?? id);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "No entity");
}

export function checkEntities(ids: EntityId[]): EntityId[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  if (unique.some((id) => !ENTITY_IDS.includes(id))) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  return ENTITY_IDS.filter((id) => unique.includes(id));
}

export function checkLevel(level: Level): Level {
  if (!LEVELS.includes(level)) invalid("Choose Member, Admin or Superadmin.", { field: "level" });
  return level;
}

export function endSessions(personId: string, keep?: string): number {
  const before = state.sessions.length;
  state.sessions = state.sessions.filter((s) => s.personId !== personId || s.id === keep);
  return before - state.sessions.length;
}

export function sessionWords(s: Pick<AccountSession, "browser" | "deviceName">): string {
  return `${s.browser.replace(/\s+[\d.]+$/, "")} on ${s.deviceName}`;
}

export function matches(p: StoredPerson, query: PeopleQuery): boolean {
  const q = query.q?.trim().toLowerCase();
  if (q && ![p.name, p.email, p.title ?? "", p.role.name].some((v) => v.toLowerCase().includes(q))) return false;
  if (query.roleId && p.role.id !== query.roleId) return false;
  if (query.level && p.level !== query.level) return false;
  if (query.entityId && !p.entityIds.includes(query.entityId)) return false;
  if (query.status && p.status !== query.status) return false;
  return true;
}

export function roleSummary(role: Role): RoleSummary {
  return { ...role, peopleCount: live().filter((p) => p.role.id === role.id && p.status !== "deactivated").length };
}

export function checkRoleInput(input: RoleInput, ignoreId?: string): RoleInput {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) invalid("Enter a role name, such as Data Analyst.", { field: "name" });
  if (name.length > 40) invalid("Keep the role name to 40 characters or fewer.", { field: "name" });
  if (state.roles.some((r) => r.id !== ignoreId && r.name.toLowerCase() === name.toLowerCase())) {
    conflict(`There is already a role called ${name}. Choose another name.`);
  }
  if (!HEX.test(input.color)) invalid("Enter the colour as a hex code, such as #0e7490.", { field: "color" });
  return { name, color: input.color.toLowerCase(), defaultLevel: checkLevel(input.defaultLevel) };
}

export function prefsFor(who: StoredPerson): NotificationPrefRow[] {
  const stored = state.prefs.get(who.id) ?? defaultPrefs();
  state.prefs.set(who.id, stored);
  return stored.filter((row) => prefsApplyTo(row, who));
}

export function securityFor(who: StoredPerson): StoredSecurity {
  const stored = state.security.get(who.id) ?? { methods: [], recoveryCodesLeft: 0, passwordChangedAt: null };
  state.security.set(who.id, stored);
  return stored;
}

export function recoveryCode(): string {
  const part = () => Math.random().toString(36).slice(2, 6).padEnd(4, "7");
  return `${part()}-${part()}`;
}

export function objectUrl(file: Blob): string {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") return URL.createObjectURL(file);
  return `blob:mock-avatar-${newId("img")}`;
}
