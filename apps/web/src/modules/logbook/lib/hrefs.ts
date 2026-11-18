import { routes } from "@/shared/nav/routes";

/** Link to a week of a Log Book: the signed-in person's, or someone else's for Admins. */
export function logBookHref({ weekId, personId }: { weekId?: string; personId?: string }): string {
  const week = weekId ? `week=${encodeURIComponent(weekId)}` : "";
  if (personId) return week ? `${routes.logBookPerson(personId)}&${week}` : routes.logBookPerson(personId);
  return week ? `${routes.logBook}?${week}` : routes.logBook;
}
