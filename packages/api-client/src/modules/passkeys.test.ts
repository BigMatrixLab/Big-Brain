import { beforeEach, expect, it } from "vitest";
import { createApiClient } from "../client";
import { setMockSettings } from "../mock/scenario";
import { saveMockPasskeys } from "./passkeys-mock";

const api = createApiClient({ mode: "mock" });
const registration = (id: string) => ({ id, publicKey: "", algorithm: -7, authenticatorData: "", clientDataJSON: "", transports: [] });
const assertion = (id: string) => ({ id, authenticatorData: "", clientDataJSON: "", signature: "", userHandle: null });

beforeEach(() => {
  saveMockPasskeys([]);
  setMockSettings({ viewerId: "usr_misbah", delayMs: 0, scenario: "normal" } as never);
});

it("adds, signs in as the owner, and stops once a Superadmin removes them", async () => {
  await api.passkeys.add(registration("cred1"));
  setMockSettings({ viewerId: "usr_tanvir" });
  expect(await api.passkeys.list()).toEqual([]);
  await expect(api.passkeys.signIn(assertion("cred1"))).resolves.toEqual({ next: "done" });
  expect((await api.people.me()).id).toBe("usr_misbah");
  await expect(api.people.removePasskeys("usr_misbah")).rejects.toMatchObject({ code: "forbidden" });
  setMockSettings({ viewerId: "usr_tanvir" });
  expect(await api.people.removePasskeys("usr_misbah")).toMatchObject({ passkeyCount: 0 });
  await expect(api.passkeys.signIn(assertion("cred1"))).rejects.toMatchObject({ code: "invalid_input" });
});
