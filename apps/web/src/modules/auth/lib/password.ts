import { PASSWORD_MIN_LENGTH } from "@big-brain/types";

/**
 * Password rules and a rough strength guide for the new-password fields.
 * The API is the real check (minimum length and a common-password list);
 * this only helps people pick a good one before they submit.
 */

// A short local list so obvious choices are caught while typing. The API checks a longer one.
const COMMON = [
  "password",
  "passw0rd",
  "123456789012",
  "qwertyuiop",
  "letmein",
  "welcome",
  "iloveyou",
  "admin",
  "bigbrain",
  "big-matrix",
  "bigmatrix",
  "bangladesh",
];

export interface PasswordRule {
  id: "length" | "common";
  label: string;
  met: boolean;
}

export function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase().replace(/[\s_.-]/g, "");
  if (!lower) return false;
  if (/^(.)\1+$/.test(lower)) return true;
  if ("01234567890123456789".includes(lower) || "abcdefghijklmnopqrstuvwxyz".includes(lower)) return true;
  return COMMON.some((word) => {
    const w = word.replace(/[\s_.-]/g, "");
    return lower === w || (lower.startsWith(w) && /^[0-9!@#$%^&*]*$/.test(lower.slice(w.length)));
  });
}

/** The checklist under the field. Every rule must be met before saving. */
export function passwordRules(password: string): PasswordRule[] {
  return [
    { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, met: password.length >= PASSWORD_MIN_LENGTH },
    { id: "common", label: "Not a common or easy-to-guess password", met: password.length > 0 && !isCommonPassword(password) },
  ];
}

export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrength {
  /** Bars lit in the meter, 0 to 4. */
  score: StrengthLevel;
  /** Word shown next to the meter, so colour is never the only signal. */
  label: "" | "Too short" | "Weak" | "Fair" | "Good" | "Strong";
  tone: "danger" | "attention" | "success";
}

/** Length counts most; mixing kinds of characters adds a little. */
export function passwordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: "", tone: "danger" };
  if (password.length < PASSWORD_MIN_LENGTH) return { score: 1, label: "Too short", tone: "danger" };
  if (isCommonPassword(password)) return { score: 1, label: "Weak", tone: "danger" };
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  const unique = new Set(password).size;
  let points = 0;
  if (password.length >= 16) points += 1;
  if (password.length >= 20) points += 1;
  if (kinds >= 3) points += 1;
  if (unique < 6) points -= 1;
  if (points <= 0) return { score: 2, label: "Fair", tone: "attention" };
  if (points === 1) return { score: 3, label: "Good", tone: "success" };
  return { score: 4, label: "Strong", tone: "success" };
}

/** The first message to show for a new password, or undefined when it can be saved. */
export function newPasswordError(password: string): string | undefined {
  if (!password) return "Enter a new password.";
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters. A short phrase of three or four words works well.`;
  if (isCommonPassword(password)) return "This password is too easy to guess. Try a short phrase of unrelated words.";
  return undefined;
}

export function confirmPasswordError(password: string, confirm: string): string | undefined {
  if (!confirm) return "Type the new password again.";
  if (confirm !== password) return "The two passwords do not match. Type it again.";
  return undefined;
}
