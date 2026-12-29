import { DEFAULT_ACCENTS, FUI_ACCENTS, STANDARD_ACCENTS } from "@big-brain/types";
import type { AppearancePrefs, NotificationChannel, Role } from "@big-brain/types";
import { entities } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockShellRead, mockWrite, newId, notFound, nowIso } from "../mock/transport";
import { recordAudit } from "./audit";
import { mockFundTrackerGranted } from "./fund-tracker";
import { mockPasskeys, saveMockPasskeys } from "./passkeys-mock";
import { mockGitOrganizerChoice } from "./git-organizer";
import { mockOffboarding, mockRunScheduledDeactivations } from "./people-offboarding";
import { mockPeopleHub, type PeopleMockInternals } from "./people-hub";
import type { PeopleApi } from "./people";
import { mockSignatureMethods } from "./people-signature-mock";
import { EMAIL, LEVEL_WORD, PHONE, type StoredPerson, currentSessionId, state } from "./people-mock-data";
import { audit, checkEntities, checkLevel, checkRoleInput, endSessions, entityWords, find, findRole, guardLastSuperadmin, live, matches, me, need, objectUrl, prefsFor, recoveryCode, ref, roleSummary, securityFor, sessionWords, superadminOnly, toAccount, toPerson } from "./people-mock-helpers";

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
export function hubInternals(): PeopleMockInternals {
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
    setEmail: (id, raw) => {
      const p = find(id);
      const email = raw.trim().toLowerCase();
      if (!EMAIL.test(email) || email.length > 320) invalid("Enter a work email, such as name@big-matrix.com.", { field: "email" });
      if (email === p.email.toLowerCase()) return false;
      if (state.people.some((o) => o.id !== p.id && o.email.toLowerCase() === email)) conflict("Another account already uses that email address.", { field: "email" });
      const before = p.email;
      p.email = email;
      audit(p, "person.email_changed", `Email changed from ${before} to ${email}`);
      return true;
    },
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
    me: () =>
      mockShellRead(() => {
        const choice = mockGitOrganizerChoice(me().id);
        const person = choice === undefined ? toPerson(me()) : { ...toPerson(me()), gitOrganizerAccess: choice };
        return mockFundTrackerGranted(person.id) && person.level !== "superadmin" ? { ...person, fundTrackerAccess: true } : person;
      }),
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

    changeEmail: (raw) =>
      mockWrite(() => {
        superadminOnly("Only a Superadmin can change an email address.");
        const who = me();
        const email = raw.trim().toLowerCase();
        if (!EMAIL.test(email) || email.length > 320) invalid("Enter a work email, such as name@big-matrix.com.", { field: "email" });
        if (email === who.email.toLowerCase()) return toPerson(who);
        if (state.people.some((p) => p.id !== who.id && p.email.toLowerCase() === email)) conflict("Another account already uses that email address.");
        const before = who.email;
        who.email = email;
        audit(who, "person.email_changed", `Email changed from ${before} to ${email}`);
        return toPerson(who);
      }),

    setAvatar: async (file, onProgress) => {
      const check = () => {
        if (file === null) return;
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) invalid("Choose a PNG, JPG or WebP photo.", { field: "avatar" });
        if (file.size > 2 * 1024 * 1024) invalid("Choose a photo under 2 MB.", { field: "avatar" });
      };
      if (file !== null && onProgress) {
        // The mock has no network: step the bar up like a real upload would.
        check();
        for (let percent = 0; percent < 100; percent += 20) {
          onProgress(percent);
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
        onProgress(100);
      }
      return mockWrite(() => {
        const who = me();
        if (file === null) {
          who.avatarUrl = undefined;
          return toPerson(who);
        }
        check();
        who.avatarUrl = objectUrl(file);
        return toPerson(who);
      });
    },

    ...mockSignatureMethods(),

    appearance: () =>
      mockRead(() => state.appearance.get(me().id) ?? { theme: "standard", mode: "dark", accent: { ...DEFAULT_ACCENTS }, sounds: false }),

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
        state.pushDevices.add(me().id);
      }),

    completeSetup: ({ notifications }) =>
      mockWrite(() => {
        if (notifications === "on" && !state.pushDevices.has(me().id)) conflict("Notifications are not on for this device yet. Turn them on to finish setting up.");
        return toPerson(me());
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
          passkeyCount: 0,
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

    removePasskeys: (id) =>
      mockWrite(() => {
        superadminOnly("Only Superadmins can remove someone's passkeys.");
        const target = find(id);
        const n = toAccount(target).passkeyCount;
        if (n === 0) conflict(`${target.name} has no passkeys.`);
        saveMockPasskeys(mockPasskeys().filter((p) => p.personId !== id));
        audit(target, "person.passkeys_removed", `${n} ${n === 1 ? "passkey" : "passkeys"} removed`);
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

    deletePerson: (id) =>
      mockWrite(() => {
        const who = superadminOnly("Only Superadmins can delete accounts.");
        const target = find(id);
        if (target.id === who.id) conflict("You cannot delete your own account. Ask another Superadmin.");
        guardLastSuperadmin(target);
        const ended = endSessions(target.id);
        recordAudit({
          actor: ref(me()),
          action: "person.deleted",
          target: { type: "person", id: target.id, label: "Deleted user" },
          details: `Account deleted. Their records now show as Deleted user. Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}`,
        });
        target.deletedAt = nowIso();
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
