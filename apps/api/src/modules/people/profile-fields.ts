import type { schema } from "@big-brain/db";
import { bad } from "./service";

// Checks for the name, phone and title fields, shared by a person's own profile edit and the Superadmin's.

const PHONE = /^\+?[0-9 ()-]{7,20}$/;

type UserSet = Partial<typeof schema.users.$inferInsert>;

/** The columns to set for the given fields, or invalid_input naming the first field that is wrong. */
export function profileFields(input: { name?: string; phone?: string; title?: string }, whose: "your" | "their" = "your"): UserSet {
  const set: UserSet = {};
  if (input.name !== undefined) {
    const name = input.name.trim().replace(/\s+/g, " ");
    if (!name) bad("name", whose === "your" ? "Enter your name as you want colleagues to see it." : "Enter their name as colleagues should see it.");
    if (name.length > 80) bad("name", `Keep ${whose === "your" ? "your" : "the"} name to 80 characters or fewer.`);
    set.name = name;
  }
  if (input.phone !== undefined) {
    const phone = input.phone.trim();
    if (phone && !PHONE.test(phone)) bad("phone", "Enter a phone number with digits only, such as +880 1712 345678.");
    set.phone = phone || null;
  }
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length > 80) bad("title", `Keep ${whose === "your" ? "your" : "the"} title to 80 characters or fewer.`);
    set.title = title || null;
  }
  return set;
}
