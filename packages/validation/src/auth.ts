import { z } from "zod";

// Not imported from ./index: index re-exports this file, and a cycle would leave these undefined at load.
const emailField = z.string({ error: "Enter an email address like name@big-matrix.com." }).trim().toLowerCase().email("Enter an email address like name@big-matrix.com.");

// Validation schemas for the auth module (docs/07-api, "Sign-in, password and 2FA"). Messages say how to fix the problem.

export const signInBody = z.object({
  email: z.string({ error: "Enter your email." }).trim().toLowerCase().min(1, "Enter your email.").max(320),
  password: z.string({ error: "Enter your password." }).min(1, "Enter your password.").max(1000),
});

export const verifyTwoFactorBody = z.object({
  code: z.string({ error: "Enter the code." }).trim().min(1, "Enter the code.").max(64),
  method: z.enum(["app", "email", "recovery"], { error: "Choose how to verify." }),
  rememberDevice: z.boolean().optional(),
});

export const forgotPasswordBody = z.object({ email: emailField });

export const tokenBody = z.object({ token: z.string().min(1).max(200) });

export const resetPasswordBody = z.object({
  token: z.string().min(1).max(200),
  password: z.string({ error: "Enter a new password." }).max(1000),
});

export const acceptInviteBody = z.object({
  token: z.string().min(1).max(200),
  password: z.string({ error: "Enter a password." }).max(1000),
  profile: z.object({
    displayName: z
      .string({ error: "Enter your name as colleagues should see it." })
      .trim()
      .min(1, "Enter your name as colleagues should see it.")
      .max(80, "Keep your name to 80 characters or fewer."),
    phone: z.string().trim().max(30).optional(),
    title: z.string().trim().max(80, "Keep your title to 80 characters or fewer.").optional(),
  }),
});

export const confirmTwoFactorBody = z.object({ code: z.string({ error: "Enter the code from your app." }).trim().min(1, "Enter the code from your app.").max(20) });

export const changePasswordBody = z.object({
  current: z.string().max(1000).optional(),
  next: z.string({ error: "Enter a new password." }).max(1000),
});
