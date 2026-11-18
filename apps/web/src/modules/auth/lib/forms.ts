/** Field checks for the sign-in and account pages. Each returns how to fix it, or undefined. */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailError(value: string): string | undefined {
  const email = value.trim();
  if (!email) return "Enter your work email.";
  if (!EMAIL_PATTERN.test(email)) return "Enter an email like name@big-matrix.com.";
  return undefined;
}

export function requiredError(message: string) {
  return (value: string): string | undefined => (value.trim() ? undefined : message);
}

/** Bangladeshi or international numbers: digits, spaces, dashes and a leading +, 8 to 15 digits. */
export function phoneError(value: string): string | undefined {
  const phone = value.trim();
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, "");
  if (!/^\+?[0-9\s-]+$/.test(phone) || digits.length < 8 || digits.length > 15) {
    return "Enter a phone number like +880 1712 345678.";
  }
  return undefined;
}

/** Recovery codes look like ABCD-EFGH; spaces and case do not matter. */
export function recoveryCodeError(value: string): string | undefined {
  const code = value.replace(/[\s-]/g, "");
  if (!code) return "Enter one of your recovery codes.";
  if (!/^[A-Za-z0-9]{8}$/.test(code)) return "Recovery codes have 8 letters and numbers, like ABCD-EFGH.";
  return undefined;
}

/** "3 tries left", "1 try left". */
export function triesLeft(count: number): string {
  return count === 1 ? "1 try left" : `${count} tries left`;
}
