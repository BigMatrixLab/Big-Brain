import { z } from "zod";

// Not imported from ./index: index re-exports this file, and a cycle would leave these undefined at load.
const levelField = z.enum(["member", "admin", "superadmin"], { error: "Choose Member, Admin or Superadmin." });
const entityIdsField = z
  .array(z.enum(["solutions", "lab"], { error: "Choose Company, Lab or both." }), { error: "Choose Company, Lab or both." })
  .min(1, "Choose Company, Lab or both.");
const hex = z.string({ error: "Enter the colour as a hex code, such as #0e7490." }).regex(/^#[0-9a-fA-F]{6}$/, "Enter the colour as a hex code, such as #0e7490.");

// Validation schemas for the people module (docs/07-api, "Accounts & Security" and "Roles & People").

export const profileUpdateBody = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  title: z.string().optional(),
});

/** A Superadmin changing their own sign-in address (Settings, Profile). */
export const changeEmailBody = z.object({
  email: z.string({ error: "Enter a work email, such as name@big-matrix.com." }).trim().toLowerCase().min(1, "Enter a work email, such as name@big-matrix.com.").max(320, "Keep the email to 320 characters or fewer.").email("Enter a work email, such as name@big-matrix.com."),
});

export const avatarUploadBody = z.object({
  type: z.enum(["image/png", "image/jpeg", "image/webp"], { error: "Choose a PNG, JPG or WebP photo." }),
  size: z.number({ error: "Choose a photo under 2 MB." }).int().positive("Choose a photo with content."),
});

export const avatarSetBody = z.object({ fileId: z.string().min(1).max(100) });

/** POST /v1/me/signature/upload-url (Superadmins). */
export const signatureUploadBody = z.object({
  type: z.enum(["image/png", "image/jpeg", "image/webp"], { error: "Choose a PNG, JPG or WebP signature under 1 MB." }),
  size: z.number({ error: "Choose a PNG, JPG or WebP signature under 1 MB." }).int().positive("Choose a signature image with content."),
});

/** PUT /v1/me/signature */
export const signatureSetBody = z.object({ fileId: z.string().min(1).max(100) });

export const appearanceBody = z.object({
  theme: z.enum(["standard", "fui"], { error: "Choose Standard or FUI." }),
  mode: z.enum(["auto", "light", "dark"], { error: "Choose Auto, Light or Dark." }),
  // Same lists as STANDARD_ACCENTS and FUI_ACCENTS in @big-brain/types. Optional, so older clients keep working.
  accent: z
    .object({
      standard: z.enum(["green", "amber", "blue", "violet", "pink", "teal", "graphite", "orange", "lime", "cyan", "fuchsia", "navy", "slate", "sage"], { error: "Choose one of the Standard colours." }),
      fui: z.enum(["green", "cyan", "teal", "lime", "amber", "magenta", "orange", "lemon", "purple", "sakura", "mint", "radium", "arc", "fuchsia"], { error: "Choose one of the FUI colours." }),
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

export const completeSetupBody = z.object({ notifications: z.enum(["on", "unsupported"], { error: "Turn notifications on to finish setting up." }) });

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
