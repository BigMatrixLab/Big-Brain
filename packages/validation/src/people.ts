import { z } from "zod";

// Not imported from ./index: index re-exports this file, and a cycle would leave these undefined at load.
const levelField = z.enum(["member", "admin", "superadmin"], { error: "Choose Member, Admin or Superadmin." });
const entityIdsField = z
  .array(z.enum(["solutions", "lab"], { error: "Choose Solutions, Lab or both." }), { error: "Choose Solutions, Lab or both." })
  .min(1, "Choose Solutions, Lab or both.");
const hex = z.string({ error: "Enter the colour as a hex code, such as #0e7490." }).regex(/^#[0-9a-fA-F]{6}$/, "Enter the colour as a hex code, such as #0e7490.");

// Validation schemas for the people module (docs/07-api, "Accounts & Security" and "Roles & People").

export const profileUpdateBody = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  title: z.string().optional(),
});

export const avatarUploadBody = z.object({
  type: z.enum(["image/png", "image/jpeg", "image/webp"], { error: "Choose a PNG, JPG or WebP photo." }),
  size: z.number({ error: "Choose a photo under 2 MB." }).int().positive("Choose a photo with content."),
});

export const avatarSetBody = z.object({ fileId: z.string().min(1).max(100) });

export const appearanceBody = z.object({
  theme: z.enum(["standard", "fui"], { error: "Choose Standard or FUI." }),
  mode: z.enum(["auto", "light", "dark"], { error: "Choose Auto, Light or Dark." }),
  // Same lists as STANDARD_ACCENTS and FUI_ACCENTS in @big-brain/types. Optional, so older clients keep working.
  accent: z
    .object({
      standard: z.enum(["amber", "blue", "violet", "pink", "teal", "graphite"], { error: "Choose one of the Standard colours." }),
      fui: z.enum(["green", "cyan", "ice", "blue", "violet", "teal", "lime", "amber", "magenta"], { error: "Choose one of the FUI colours." }),
    })
    .optional(),
  sounds: z.boolean({ error: "Choose whether sounds are on." }),
});

export const notificationPrefsBody = z.object({
  changes: z
    .array(
      z.object({
        event: z.string().min(1).max(60),
        channel: z.enum(["inApp", "email", "push"]),
        enabled: z.boolean(),
      }),
    )
    .max(60),
});

export const pushSubscriptionBody = z.object({
  endpoint: z.string().url("The browser did not return a push address. Try again.").max(2000).optional(),
  expirationTime: z.number().nullable().optional(),
  keys: z.record(z.string(), z.string()).optional(),
});

export const peopleQueryParams = z.object({
  q: z.string().max(100).optional(),
  roleId: z.string().max(100).optional(),
  level: levelField.optional(),
  entityId: z.enum(["solutions", "lab"]).optional(),
  status: z.enum(["active", "invited", "deactivated"]).optional(),
});

export const inviteBody = z.object({
  name: z.string({ error: "Enter the person's full name." }).trim().min(1, "Enter the person's full name.").max(80, "Keep the name to 80 characters or fewer."),
  email: z.string({ error: "Enter a work email, such as name@big-matrix.com." }).trim().toLowerCase().email("Enter a work email, such as name@big-matrix.com."),
  roleId: z.string({ error: "Choose a role from the list." }).min(1, "Choose a role from the list.").max(100),
  level: levelField,
  entityIds: entityIdsField,
  /** False holds the invite email until a letter is issued (the resend sends it). */
  sendEmail: z.boolean().optional(),
});

export const setRoleBody = z
  .object({ roleId: z.string().min(1).max(100).optional(), level: levelField.optional() })
  .refine((v) => v.roleId !== undefined || v.level !== undefined, "Choose a role or a permission level.");

export const setEntitiesBody = z.object({ entityIds: entityIdsField });

export const roleBody = z.object({
  name: z
    .string({ error: "Enter a role name, such as Data Analyst." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Enter a role name, such as Data Analyst.").max(40, "Keep the role name to 40 characters or fewer.")),
  color: hex,
  defaultLevel: levelField,
});
