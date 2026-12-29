import {
  MAX_PASSKEYS,
  type Passkey,
  type PasskeyAssertion,
  type PasskeyCreationOptions,
  type PasskeyRegistration,
  type PasskeySignInOptions,
  type SignInResult,
} from "@big-brain/types";
import type { Http } from "../http";
import { conflict, invalid, mockRead, mockWrite, newId, notFound, nowIso, viewer } from "../mock/transport";
import { completeMockSignIn, markFreshSignIn } from "./auth";
import { MOCK_WRONG_PASSWORD } from "./people";
import { mockPasskeys, saveMockPasskeys } from "./passkeys-mock";

/** Passkeys: sign in with a fingerprint, face, PIN or security key. The browser part is in apps/web/src/shared/passkeys. */
export interface PasskeysApi {
  /** Before signing in. No account is named: the passkey says whose it is. */
  signInOptions(): Promise<PasskeySignInOptions>;
  /** Signs in without a password or 2FA code. `change_password` after a Superadmin reset the password. */
  signIn(assertion: PasskeyAssertion): Promise<SignInResult>;
  /** Your own, newest first. */
  list(): Promise<Passkey[]>;
  /** First step of adding one. A wrong password is `invalid_input` with `details.password`. */
  startAdding(password: string): Promise<PasskeyCreationOptions>;
  add(registration: PasskeyRegistration): Promise<Passkey>;
  rename(id: string, name: string): Promise<Passkey>;
  remove(id: string): Promise<void>;
}

const randomChallenge = () => btoa(String.fromCharCode(...globalThis.crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");

/** Works with the browser's real passkey window on localhost, but checks nothing. */
export function mockPasskeysApi(): PasskeysApi {
  const rpId = () => globalThis.location?.hostname ?? "localhost";
  const mine = () => mockPasskeys().filter((p) => p.personId === viewer().id);
  const strip = ({ id, name, createdAt, lastUsedAt, synced }: Passkey): Passkey => ({ id, name, createdAt, lastUsedAt, synced });
  return {
    signInOptions: () => mockRead(() => ({ challenge: randomChallenge(), rpId: rpId() })),
    signIn: (assertion) =>
      mockWrite((): SignInResult => {
        const all = mockPasskeys();
        const found = all.find((p) => p.credentialId === assertion.id);
        if (!found) return invalid("That passkey does not open an account here. Use another one, or your password.");
        found.lastUsedAt = nowIso();
        saveMockPasskeys(all);
        completeMockSignIn(found.personId);
        return { next: "done" };
      }),
    list: () => mockRead(() => mine().map(strip).reverse()),
    startAdding: (password) =>
      mockWrite(() => {
        if (password === MOCK_WRONG_PASSWORD) {
          const message = "That is not your password. Check it and try again.";
          invalid(message, { password: message });
        }
        if (mine().length >= MAX_PASSKEYS) conflict(`You have ${MAX_PASSKEYS} passkeys, the most an account can have. Remove one first.`);
        const me = viewer();
        return {
          challenge: randomChallenge(),
          rpId: rpId(),
          rpName: "Big-Matrix Ops",
          user: { id: btoa(me.id).replace(/=+$/, ""), name: me.email, displayName: me.name },
          algorithms: [-7, -257],
          exclude: mine().map((p) => ({ id: p.credentialId, transports: [] })),
        };
      }),
    add: (registration) =>
      mockWrite(() => {
        const row = { id: newId("pky"), personId: viewer().id, credentialId: registration.id, name: "This device", createdAt: nowIso(), lastUsedAt: null, synced: false };
        saveMockPasskeys([...mockPasskeys(), row]);
        return strip(row);
      }),
    rename: (id, name) =>
      mockWrite(() => {
        const all = mockPasskeys();
        const row = all.find((p) => p.id === id && p.personId === viewer().id) ?? notFound("That passkey");
        if (!name.trim()) invalid("Enter a name.", { name: "Enter a name." });
        row.name = name.trim();
        saveMockPasskeys(all);
        return strip(row);
      }),
    remove: (id) =>
      mockWrite(() => {
        saveMockPasskeys(mockPasskeys().filter((p) => p.id !== id || p.personId !== viewer().id));
      }),
  };
}

export function httpPasskeysApi(http: Http): PasskeysApi {
  const base = "/v1/me/passkeys";
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    signInOptions: () => http.post("/auth/passkey/options"),
    signIn: async (assertion) => {
      const result = await http.post<SignInResult>("/auth/passkey/sign-in", assertion);
      if (result.next === "done") markFreshSignIn();
      return result;
    },
    list: () => http.get(base),
    startAdding: (password) => http.post(`${base}/options`, { password }),
    add: (registration) => http.post(base, registration),
    rename: (id, name) => http.patch(one(id), { name }),
    remove: (id) => http.delete(one(id)),
  };
}
