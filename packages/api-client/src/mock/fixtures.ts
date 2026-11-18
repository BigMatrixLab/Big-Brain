import type { Entity, Person, Role } from "@big-brain/types";

// Invented people only. Never put real staff details in fixtures.
// Shared by every module's mock. Module-specific data lives in modules/<module>.ts.

export const entities: Entity[] = [
  { id: "solutions", name: "Solutions", legalName: "Big-Matrix Solutions" },
  { id: "lab", name: "Lab", legalName: "Big-Matrix R&D Lab" },
];

export const roles = {
  ceo: { id: "role_ceo", name: "CEO", color: "#0e7490", defaultLevel: "superadmin" },
  coo: { id: "role_coo", name: "COO", color: "#0e7490", defaultLevel: "superadmin" },
  projectManager: { id: "role_project_manager", name: "Project Manager", color: "#b45309", defaultLevel: "admin" },
  officeManager: { id: "role_office_manager", name: "Office Manager", color: "#4d7c0f", defaultLevel: "admin" },
  researcher: { id: "role_researcher", name: "Researcher", color: "#1d4ed8", defaultLevel: "member" },
  researchAssistant: { id: "role_research_assistant", name: "Research Assistant", color: "#be185d", defaultLevel: "member" },
  softwareDeveloper: { id: "role_software_developer", name: "Software Developer", color: "#7e22ce", defaultLevel: "member" },
  designer: { id: "role_designer", name: "Designer", color: "#c2410c", defaultLevel: "member" },
} satisfies Record<string, Role>;

function person(p: Omit<Person, "status" | "logBookExempt" | "twoFactorEnabled" | "joinedAt"> & Partial<Person>): Person {
  return {
    status: "active",
    logBookExempt: false,
    twoFactorEnabled: p.level !== "member",
    joinedAt: "2025-03-02T04:00:00Z",
    ...p,
  };
}

export const people: Person[] = [
  person({ id: "usr_monir", name: "Dr Monir Uddin", email: "monir@big-matrix.com", role: roles.ceo, level: "superadmin", entityIds: ["solutions", "lab"], title: "Chief Executive Officer", logBookExempt: true, joinedAt: "2024-01-07T04:00:00Z" }),
  person({ id: "usr_tanvir", name: "Tanvir Hasan", email: "tanvir@big-matrix.com", role: roles.coo, level: "superadmin", entityIds: ["solutions", "lab"], title: "Chief Operating Officer", joinedAt: "2024-01-07T04:00:00Z" }),
  person({ id: "usr_farhan", name: "Farhan Mahmud", email: "farhan@big-matrix.com", role: roles.softwareDeveloper, level: "admin", entityIds: ["solutions"], title: "Lead Developer" }),
  person({ id: "usr_rafi", name: "Rafiul Islam", email: "rafi@big-matrix.com", role: roles.projectManager, level: "admin", entityIds: ["solutions", "lab"] }),
  // Admin without 2FA: shows the blocking "Set up 2FA" prompt in the app shell.
  person({ id: "usr_sadia", name: "Sadia Chowdhury", email: "sadia@big-matrix.com", role: roles.officeManager, level: "admin", entityIds: ["solutions", "lab"], twoFactorEnabled: false }),
  person({ id: "usr_ayesha", name: "Ayesha Rahman", email: "ayesha@big-matrix.com", role: roles.researcher, level: "member", entityIds: ["lab"] }),
  person({ id: "usr_tahmina", name: "Tahmina Akter", email: "tahmina@big-matrix.com", role: roles.researcher, level: "member", entityIds: ["lab"], twoFactorEnabled: true }),
  person({ id: "usr_nadia", name: "Nadia Karim", email: "nadia@big-matrix.com", role: roles.researchAssistant, level: "member", entityIds: ["lab"] }),
  person({ id: "usr_misbah", name: "Misbah Khan", email: "misbah@big-matrix.com", role: roles.softwareDeveloper, level: "member", entityIds: ["solutions"] }),
  person({ id: "usr_imran", name: "Imran Hossain", email: "imran@big-matrix.com", role: roles.softwareDeveloper, level: "member", entityIds: ["solutions"], joinedAt: "2026-08-03T04:00:00Z" }),
  person({ id: "usr_karim", name: "Abdul Karim", email: "karim@big-matrix.com", role: roles.designer, level: "member", entityIds: ["solutions"] }),
  person({ id: "usr_ruma", name: "Ruma Begum", email: "ruma@big-matrix.com", role: roles.researchAssistant, level: "member", entityIds: ["lab"], status: "invited", joinedAt: "2026-11-16T04:00:00Z" }),
  person({ id: "usr_jamal", name: "Jamal Uddin", email: "jamal@big-matrix.com", role: roles.softwareDeveloper, level: "member", entityIds: ["solutions"], status: "deactivated" }),
];

export function personRef(id: string) {
  const p = people.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown fixture person ${id}`);
  return { id: p.id, name: p.name, role: p.role, avatarUrl: p.avatarUrl };
}

/**
 * Fixed "now" for fixtures, so dates in mock data read naturally:
 * Wed 18 Nov 2026, 10:30 Dhaka. Pages use the real clock.
 */
export const FIXTURE_NOW = "2026-11-18T04:30:00Z";

/** ISO timestamp relative to FIXTURE_NOW, in hours (negative for the past). */
export function hoursFromNow(hours: number): string {
  return new Date(Date.parse(FIXTURE_NOW) + hours * 3_600_000).toISOString();
}

/**
 * Projects shared by every module's mock, so ids line up across Projects,
 * Chat (one channel per project: `ch_<project id without prj_>`), Meetings,
 * Finance (expense requests may reference a project) and Documents.
 * The Projects module owns the full project records; others use these refs.
 */
export const projectSeeds = [
  { id: "prj_scriptor", name: "Scriptor", entityId: "solutions", leadId: "usr_farhan", memberIds: ["usr_farhan", "usr_misbah", "usr_imran", "usr_karim", "usr_rafi"], channelId: "ch_scriptor" },
  { id: "prj_ledger", name: "Ledger Mobile", entityId: "solutions", leadId: "usr_rafi", memberIds: ["usr_rafi", "usr_misbah", "usr_karim"], channelId: "ch_ledger" },
  { id: "prj_monsoon", name: "Monsoon Sensors", entityId: "lab", leadId: "usr_ayesha", memberIds: ["usr_ayesha", "usr_nadia", "usr_tahmina", "usr_rafi"], channelId: "ch_monsoon" },
  { id: "prj_bangla_nlp", name: "Bangla NLP Corpus", entityId: "lab", leadId: "usr_tahmina", memberIds: ["usr_tahmina", "usr_nadia", "usr_ayesha"], channelId: "ch_bangla_nlp" },
  { id: "prj_website", name: "Website Refresh", entityId: "solutions", leadId: "usr_karim", memberIds: ["usr_karim", "usr_imran"], channelId: "ch_website", archived: true },
] as const;

export type ProjectSeed = (typeof projectSeeds)[number];
