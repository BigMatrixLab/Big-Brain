/** Minimum password length (docs/09-security/README.md). */
export const PASSWORD_MIN_LENGTH = 12;

/** What is wrong with a new password, phrased as how to fix it. Undefined when it is fine. */
export function newPasswordProblem(value: string, current = ""): string | undefined {
  if (value.length === 0) return "Enter a new password.";
  if (value.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`;
  if (current && value === current) return "Choose a password different from your current one.";
  return undefined;
}

export function confirmProblem(confirm: string, next: string): string | undefined {
  if (confirm.length === 0) return "Type the new password again.";
  if (confirm !== next) return "The two passwords do not match. Type it again.";
  return undefined;
}

export type PasswordStrength = "weak" | "fair" | "strong";

/** A rough guide for the meter under the field. The API makes the final check. */
export function passwordStrength(value: string): PasswordStrength {
  if (value.length < PASSWORD_MIN_LENGTH) return "weak";
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/, /\s/].filter((re) => re.test(value)).length;
  if (value.length >= 20 || (value.length >= 14 && kinds >= 3)) return "strong";
  return "fair";
}
