import { dhakaDayKey } from "@big-brain/shared";
import type {
  Level,
  OpenableProfiles,
  Person,
  PersonAccount,
  PersonDocuments,
  PersonLeave,
  PersonLogBook,
  PersonMeetings,
  PersonMoney,
  PersonProfile,
  PersonProfileEdit,
  PersonWork,
  ProfileProjectCards,
  ProfileTab,
} from "@big-brain/types";
import type { Http } from "../http";
import { ApiError } from "../errors";
import { people as fixturePeople } from "../mock/fixtures";
import { mockRead } from "../mock/transport";
import { mockDocumentsApi } from "./documents";
import { mockFinanceApi } from "./finance";
import { mockFundTrackerApi } from "./fund-tracker";
import { mockLeaveApi } from "./leave";
import { mockLogBookApi, mockLogBookNow } from "./logbook";
import { mockMeetingsOfPerson } from "./meetings";
import { mockCardsSnapshot, mockProjectsSnapshot } from "./projects";

/*
 * The person hub (docs/01-product/connected-plan.md, 1.1): an Overview and one call per tab, plus the
 * Superadmin profile edit. The mock applies the server's rules: the profile access rule (not_found) and each
 * tab's audience (forbidden), and builds each tab from the other modules' mocks, so demo people have
 * projects, cards, meetings, leave and expense requests.
 */

export interface PeopleHubApi {
  /** People whose profile you may open. Names elsewhere become links only for these ids. */
  openableProfiles(): Promise<OpenableProfiles>;
  /** Overview tab. Not found when you may not open this person's profile. */
  profile(id: string): Promise<PersonProfile>;
  /** Work tab: projects with the person's role, open cards by project (overdue first), fund calls (Superadmin). */
  profileWork(id: string): Promise<PersonWork>;
  /** Meetings tab. Admins, Superadmins and the person. */
  profileMeetings(id: string): Promise<PersonMeetings>;
  /** Log Book tab: the last 10 weeks. Admins, Superadmins and the person. */
  profileLogBook(id: string): Promise<PersonLogBook>;
  /** Leave tab. Superadmins and the person. */
  profileLeave(id: string): Promise<PersonLeave>;
  /** Money tab: expense requests and member account. No salary. Superadmins and the person. */
  profileMoney(id: string): Promise<PersonMoney>;
  /** Documents tab. Superadmins and the person. */
  profileDocuments(id: string): Promise<PersonDocuments>;
  /** Superadmin: change name, title, phone or photo of anyone. Audited. */
  editProfile(id: string, edit: PersonProfileEdit): Promise<PersonAccount>;
  /** Superadmin: set or remove (null) someone's photo. PNG, JPG or WebP up to 2 MB. */
  setPersonAvatar(id: string, file: Blob | null): Promise<PersonAccount>;
}

export function httpPeopleHub(http: Http): PeopleHubApi {
  const person = (id: string) => `/v1/people/${encodeURIComponent(id)}`;
  return {
    openableProfiles: () => http.get("/v1/people/openable"),
    profile: (id) => http.get(`${person(id)}/profile`),
    profileWork: (id) => http.get(`${person(id)}/work`),
    profileMeetings: (id) => http.get(`${person(id)}/meetings`),
    profileLogBook: (id) => http.get(`${person(id)}/logbook`),
    profileLeave: (id) => http.get(`${person(id)}/leave`),
    profileMoney: (id) => http.get(`${person(id)}/money`),
    profileDocuments: (id) => http.get(`${person(id)}/documents`),
    editProfile: (id, edit) => http.patch(`/v1/users/${encodeURIComponent(id)}/profile`, edit),
    setPersonAvatar: async (id, file) => {
      if (file === null) return http.patch(`/v1/users/${encodeURIComponent(id)}/profile`, { avatarFileId: null });
      // The same signed upload as your own photo; the Superadmin then points the person's profile at the file.
      const { uploadUrl, fileId } = await http.post<{ uploadUrl: string; fileId: string }>("/v1/me/avatar/upload-url", { type: file.type, size: file.size });
      const response = await globalThis.fetch(uploadUrl, { method: "PUT", body: file, headers: { "content-type": file.type } }).catch(() => null);
      if (!response?.ok) throw new ApiError("network_error", "The photo did not upload. Check your connection and try again.", 0);
      return http.patch(`/v1/users/${encodeURIComponent(id)}/profile`, { avatarFileId: fileId });
    },
  };
}

// ---------- Mock ----------

/** What the mock people module lends the hub (it owns the people state). */
export interface PeopleMockInternals {
  me(): Person & { level: Level };
  find(id: string): Person;
  toAccount(id: string): PersonAccount;
  /** Applies profile fields to a stored person, with the audit line. */
  patch(id: string, fields: { name?: string; title?: string | null; phone?: string | null; avatarUrl?: string | null }, details: string): void;
  objectUrl(file: Blob): string;
  /** Checks and sets someone's sign-in email, with its own audit line. False when it was the same address. */
  setEmail(id: string, email: string): boolean;
  /** The last active Superadmin cannot be deactivated. */
  guardLastSuperadmin(id: string): void;
  /** Deactivates now: status, sessions ended, audit line (the offboarding summary). */
  deactivate(id: string, action: "person.offboarded" | "person.deactivated", details: string): void;
  /** Sets or clears (null) the scheduled deactivation day, with the audit line. */
  schedule(id: string, on: string | null, action: "person.deactivation_scheduled" | "person.deactivation_cancelled", details: string): void;
  /** People with a deactivation scheduled that are not deactivated yet. */
  scheduled(): { id: string; on: string }[];
}

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };
const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const DENIED: Record<ProfileTab, string> = {
  work: "You cannot open this person's work.",
  meetings: "Only Admins, Superadmins and the person can see their meetings.",
  logbook: "Only Admins, Superadmins and the person can see their Log Book.",
  leave: "Only Superadmins and the person can see their leave.",
  money: "Only Superadmins and the person can see their expense requests and account.",
  documents: "Only Superadmins and the person can see their documents.",
  account: "Only Admins and Superadmins can see account details.",
  activity: "You cannot open this person's activity.",
};

function forbidden(message: string): never {
  throw new ApiError("forbidden", message, 403);
}

function bad(field: string, message: string): never {
  throw new ApiError("invalid_input", message, 400, { field, [field]: message });
}

/** The profile access rule, as the server applies it. */
export function mockCanOpenProfile(viewer: { id: string; level: Level }, targetId: string): boolean {
  if (RANK[viewer.level] >= RANK.admin || viewer.id === targetId) return true;
  return mockProjectsSnapshot().some((p) => p.leadIds.includes(viewer.id) && p.memberIds.includes(targetId));
}

/** Tabs after Overview that this viewer gets on this person's profile. */
export function mockTabsFor(viewer: { id: string; level: Level }, targetId: string): ProfileTab[] {
  const self = viewer.id === targetId;
  const tabs: ProfileTab[] = ["work"];
  if (RANK[viewer.level] >= RANK.admin || self) tabs.push("meetings", "logbook");
  if (viewer.level === "superadmin" || self) tabs.push("leave", "money", "documents");
  if (RANK[viewer.level] >= RANK.admin) tabs.push("account");
  tabs.push("activity");
  return tabs;
}

const today = () => dhakaDayKey(mockLogBookNow());

export function mockPeopleHub(x: PeopleMockInternals): PeopleHubApi {
  /** The delay and error scenario every mock read has, then the person once the viewer may open the tab. */
  async function open(id: string, tab?: ProfileTab): Promise<{ who: Person; self: boolean; viewer: Person & { level: Level } }> {
    await mockRead(() => 0);
    const viewer = x.me();
    const who = x.find(id);
    if (!mockCanOpenProfile(viewer, id)) throw new ApiError("not_found", "That person was not found.", 404);
    if (tab && !mockTabsFor(viewer, id).includes(tab)) forbidden(DENIED[tab]);
    return { who, self: viewer.id === id, viewer };
  }

  /** Someone's leave requests, for the viewer who may see them (the person, or a Superadmin). */
  async function leaveRequestsOf(id: string, self: boolean) {
    const leave = mockLeaveApi();
    return self ? (await leave.me()).requests : (await leave.listRequests()).filter((r) => r.person.id === id);
  }

  return {
    openableProfiles: async () => {
      await mockRead(() => 0);
      const viewer = x.me();
      const everyone = [viewer.id];
      if (RANK[viewer.level] >= RANK.admin) return { ids: fixturePeople.map((p) => p.id) };
      for (const p of mockProjectsSnapshot()) if (p.leadIds.includes(viewer.id)) everyone.push(...p.memberIds);
      return { ids: [...new Set(everyone)] };
    },

    profile: async (id) => {
      const { who, self, viewer } = await open(id);
      const sharedOnly = !self && viewer.level === "member";
      const projects = sharedProjects(who.id, sharedOnly ? viewer.id : undefined);
      const until = (await leaveRequestsOf(id, self).catch(() => [])).find((r) => r.status === "approved" && r.startOn <= today() && today() <= r.endOn)?.endOn ?? null;
      const stored = x.toAccount(id);
      return {
        person: who,
        isSelf: self,
        onLeaveUntil: until,
        projectCount: projects.filter((p) => p.status === "active").length,
        tabs: mockTabsFor(viewer, id),
        scheduledDeactivation: viewer.level === "superadmin" && stored.deactivateOn ? { on: stored.deactivateOn, by: null } : null,
      };
    },

    profileWork: async (id) => {
      const { who, self, viewer } = await open(id, "work");
      const sharedOnly = !self && viewer.level === "member";
      const projects = sharedProjects(who.id, sharedOnly ? viewer.id : undefined);
      const active = new Set(projects.filter((p) => p.status === "active").map((p) => p.id));
      const day = today();
      const cards = mockCardsSnapshot().filter((c) => c.assigneeIds.includes(id) && !c.done && active.has(c.projectId));
      const rank = (dueOn: string | null) => (dueOn === null ? 2 : dueOn < day ? 0 : 1);
      const cardsByProject: ProfileProjectCards[] = projects
        .filter((p) => active.has(p.id))
        .map((p) => ({
          project: { id: p.id, name: p.name, key: p.key },
          cards: cards
            .filter((c) => c.projectId === p.id)
            .map((c) => ({ id: c.id, reference: c.ref, title: c.title, dueOn: c.dueOn, overdue: c.dueOn !== null && c.dueOn < day, laneName: c.laneName }))
            .sort((a, b) => rank(a.dueOn) - rank(b.dueOn) || (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.reference.localeCompare(b.reference)),
        }))
        .filter((g) => g.cards.length > 0)
        .sort((a, b) => Number(b.cards.some((c) => c.overdue)) - Number(a.cards.some((c) => c.overdue)) || a.project.name.localeCompare(b.project.name));
      const calls =
        viewer.level === "superadmin"
          ? (await mockFundTrackerApi().list())
              .filter((o) => ["found", "applying", "applied"].includes(o.stage) && (o.owner?.id === id || o.assignees.some((a) => a.id === id)))
              .map((o) => ({ id: o.id, title: o.title, funder: o.funder, stage: o.stage, closesOn: o.closesOn, role: o.owner?.id === id ? ("owner" as const) : ("team" as const) }))
          : null;
      return {
        sharedOnly,
        projects: projects.map((p) => ({ id: p.id, name: p.name, key: p.key, status: p.status, role: p.role, openCards: cards.filter((c) => c.projectId === p.id).length })),
        cardsByProject,
        fundCalls: calls,
      };
    },

    profileMeetings: async (id) => {
      await open(id, "meetings");
      return mockMeetingsOfPerson(id);
    },

    profileLogBook: async (id) => {
      const { who } = await open(id, "logbook");
      if (who.logBookExempt || who.status !== "active") return { exempt: true, weeks: [] };
      return { exempt: false, weeks: await mockLogBookApi().weeks({ personId: id, count: 10 }) };
    },

    profileLeave: async (id) => {
      const { self } = await open(id, "leave");
      const leave = mockLeaveApi();
      const balances = self ? (await leave.me()).balances : (await leave.person(id)).balances;
      const requests = await leaveRequestsOf(id, self);
      const day = today();
      const live = (r: (typeof requests)[number]) => (r.status === "pending" || r.status === "approved") && r.endOn >= day;
      return { balances, upcoming: requests.filter(live).sort((a, b) => a.startOn.localeCompare(b.startOn)), past: requests.filter((r) => !live(r)) };
    },

    profileMoney: async (id) => {
      const { self } = await open(id, "money");
      const finance = mockFinanceApi();
      const requests = self ? await finance.myRequests() : (await finance.allRequests()).filter((r) => r.requester.id === id);
      const all = self ? await finance.myAccount() : await finance.allAccounts();
      const rows = all.rows.filter((r) => r.person.id === id);
      const sum = (key: "totalPoisha" | "paidPoisha" | "duePoisha") => rows.reduce((total, r) => total + r[key], 0);
      return {
        requests: requests.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
        account: { rows, totalPoisha: sum("totalPoisha"), paidPoisha: sum("paidPoisha"), duePoisha: sum("duePoisha") },
      };
    },

    profileDocuments: async (id) => {
      const { self } = await open(id, "documents");
      const documents = mockDocumentsApi();
      if (self) return documents.mine();
      return { documents: (await documents.hub({ personId: id })).filter((d) => d.status !== "draft"), uploads: [] };
    },

    editProfile: async (id, edit) => {
      await mockRead(() => 0);
      const viewer = x.me();
      if (viewer.level !== "superadmin") forbidden("Only Superadmins can edit someone else's profile.");
      const target = x.find(id);
      const fields: Parameters<PeopleMockInternals["patch"]>[1] = {};
      const changed: string[] = [];
      if (edit.email !== undefined) x.setEmail(id, edit.email);
      if (edit.name !== undefined) {
        const name = edit.name.trim().replace(/\s+/g, " ");
        if (!name) bad("name", "Enter their name as colleagues should see it.");
        if (name.length > 80) bad("name", "Keep the name to 80 characters or fewer.");
        if (name !== target.name) {
          fields.name = name;
          changed.push(`name (${target.name} to ${name})`);
        }
      }
      if (edit.phone !== undefined) {
        const phone = edit.phone.trim();
        if (phone && !PHONE.test(phone)) bad("phone", "Enter a phone number with digits only, such as +880 1712 345678.");
        if ((phone || null) !== (target.phone ?? null)) {
          fields.phone = phone || null;
          changed.push("phone");
        }
      }
      if (edit.title !== undefined) {
        const title = edit.title.trim();
        if (title.length > 80) bad("title", "Keep the title to 80 characters or fewer.");
        if ((title || null) !== (target.title ?? null)) {
          fields.title = title || null;
          changed.push("title");
        }
      }
      if (edit.avatarFileId === null && target.avatarUrl) {
        fields.avatarUrl = null;
        changed.push("photo removed");
      }
      if (changed.length > 0) x.patch(id, fields, `Changed ${changed.join(", ")}`);
      return x.toAccount(id);
    },

    setPersonAvatar: async (id, file) => {
      await mockRead(() => 0);
      if (x.me().level !== "superadmin") forbidden("Only Superadmins can edit someone else's profile.");
      const target = x.find(id);
      if (file === null) {
        if (target.avatarUrl) x.patch(id, { avatarUrl: null }, "Changed photo removed");
        return x.toAccount(id);
      }
      if (!PHOTO_TYPES.includes(file.type)) bad("avatar", "Choose a PNG, JPG or WebP photo.");
      if (file.size > 2 * 1024 * 1024) bad("avatar", "Choose a photo under 2 MB.");
      x.patch(id, { avatarUrl: x.objectUrl(file) }, "Changed photo");
      return x.toAccount(id);
    },
  };
}

/** A person's active and archived projects with their role, optionally only those another person is in too. */
function sharedProjects(personId: string, sharedWith?: string) {
  return mockProjectsSnapshot()
    .filter((p) => p.memberIds.includes(personId) && (!sharedWith || p.memberIds.includes(sharedWith)))
    .map((p) => ({ id: p.id, name: p.name, key: p.key, status: p.status, role: p.leadIds.includes(personId) ? ("lead" as const) : p.overseerId === personId ? ("overseer" as const) : ("member" as const) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
