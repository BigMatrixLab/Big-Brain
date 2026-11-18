import type { Entity, Person, Role } from "@big-brain/types";

// Invented people only. Never put real staff details in fixtures.

export const entities: Entity[] = [
  { id: "solutions", name: "Solutions", legalName: "Big-Matrix Solutions" },
  { id: "lab", name: "Lab", legalName: "Big-Matrix R&D Lab" },
];

const roles = {
  ceo: { id: "role_ceo", name: "CEO", color: "#0e7490" },
  researcher: { id: "role_researcher", name: "Researcher", color: "#1d4ed8" },
  researchAssistant: { id: "role_research_assistant", name: "Research Assistant", color: "#be185d" },
  softwareDeveloper: { id: "role_software_developer", name: "Software Developer", color: "#7e22ce" },
} satisfies Record<string, Role>;

export const people: Person[] = [
  {
    id: "usr_01JD8M3K2Q7V",
    name: "Dr Monir Uddin",
    email: "monir@big-matrix.com",
    role: roles.ceo,
    level: "superadmin",
    entityIds: ["solutions", "lab"],
  },
  {
    id: "usr_01JD8M3K2Q8A",
    name: "Ayesha Rahman",
    email: "ayesha@big-matrix.com",
    role: roles.researcher,
    level: "member",
    entityIds: ["lab"],
  },
  {
    id: "usr_01JD8M3K2Q8B",
    name: "Nadia Karim",
    email: "nadia@big-matrix.com",
    role: roles.researchAssistant,
    level: "member",
    entityIds: ["lab"],
  },
  {
    id: "usr_01JD8M3K2Q8C",
    name: "Farhan Mahmud",
    email: "farhan@big-matrix.com",
    role: roles.softwareDeveloper,
    level: "admin",
    entityIds: ["solutions"],
  },
  {
    id: "usr_01JD8M3K2Q8D",
    name: "Misbah Khan",
    email: "misbah@big-matrix.com",
    role: roles.softwareDeveloper,
    level: "member",
    entityIds: ["solutions"],
  },
];
