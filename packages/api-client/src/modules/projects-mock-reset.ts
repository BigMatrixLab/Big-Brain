import { resetMockProjectNotes } from "./project-notes-mock";
import { resetMockOrders } from "../mock/personal-order";
import { resetMockProjects as resetProjectData } from "./projects-mock-data";

/** Puts the mock projects, and their notes, back to the seed data. For tests. */
export function resetMockProjects(): void {
  resetProjectData();
  resetMockProjectNotes();
  resetMockOrders();
}
