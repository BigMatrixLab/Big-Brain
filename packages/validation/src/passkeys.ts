import { z } from "zod";

// Passkeys (docs/07-api, "Passkeys"). Binary fields are base64url.
const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+$/);

/** Adding a passkey starts with the account's password, so a borrowed open browser cannot add one. */
export const passkeyOptionsBody = z.object({ password: z.string({ error: "Enter your password." }).min(1, "Enter your password.").max(1000) });

export const passkeyRegistrationBody = z.object({
  id: b64(1400),
  publicKey: b64(2000),
  algorithm: z.number().int(),
  authenticatorData: b64(6000),
  clientDataJSON: b64(4000),
  transports: z.array(z.string().max(20)).max(10),
});

export const passkeyAssertionBody = z.object({
  id: b64(1400),
  authenticatorData: b64(6000),
  clientDataJSON: b64(4000),
  signature: b64(2000),
  userHandle: b64(200).nullable(),
});

export const passkeyNameBody = z.object({
  name: z.string({ error: "Enter a name." }).trim().min(1, "Enter a name.").max(60, "Keep the name to 60 characters or fewer."),
});
