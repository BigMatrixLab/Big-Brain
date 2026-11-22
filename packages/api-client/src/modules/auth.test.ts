import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../errors";
import { people } from "../mock/fixtures";
import { getMockSettings, resetMockSettings, setMockSettings } from "../mock/scenario";
import { MOCK_AUTH, maskEmail, mockAuthApi, resetMockAuth } from "./auth";
import { MOCK_WRONG_PASSWORD } from "./people";

const auth = mockAuthApi();

// Members without 2FA, a member with 2FA, and an Admin (2FA on by default).
const MEMBER = "nadia@big-matrix.com";
const MEMBER_2FA = "tahmina@big-matrix.com";

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error("Expected the call to fail");
}

beforeEach(() => {
  resetMockAuth();
  setMockSettings({ scenario: "normal", delayMs: 0 });
});

afterEach(() => {
  resetMockSettings();
});

describe("session", () => {
  it("is signed in by default so the app can be clicked through", async () => {
    await expect(auth.session()).resolves.toEqual({ signedIn: true });
  });

  it("is signed out after signOut", async () => {
    await auth.signOut();
    await expect(auth.session()).resolves.toEqual({ signedIn: false });
  });
});

describe("signIn", () => {
  it("signs a member without 2FA straight in and makes them the viewer", async () => {
    await auth.signOut();
    await expect(auth.signIn({ email: MEMBER, password: MOCK_AUTH.password })).resolves.toEqual({ next: "done" });
    await expect(auth.session()).resolves.toEqual({ signedIn: true });
    expect(getMockSettings().viewerId).toBe("usr_nadia");
  });

  it("ignores case and spaces in the email", async () => {
    await expect(auth.signIn({ email: "  Nadia@Big-Matrix.com ", password: MOCK_AUTH.password })).resolves.toEqual({ next: "done" });
  });

  it("gives the same error for a wrong password and an unknown email, with tries left", async () => {
    const wrong = await failure(auth.signIn({ email: MEMBER, password: "not-the-password" }));
    const unknown = await failure(auth.signIn({ email: "nobody@big-matrix.com", password: MOCK_AUTH.password }));
    expect(wrong).toMatchObject({ code: "invalid_input", message: "Email or password is wrong", details: { attemptsLeft: 4 } });
    expect(unknown).toMatchObject({ code: "invalid_input", message: "Email or password is wrong", details: { attemptsLeft: 4 } });
  });

  it("does not sign in deactivated or still-invited people", async () => {
    const deactivated = await failure(auth.signIn({ email: "jamal@big-matrix.com", password: MOCK_AUTH.password }));
    const invited = await failure(auth.signIn({ email: "ruma@big-matrix.com", password: MOCK_AUTH.password }));
    expect(deactivated.code).toBe("invalid_input");
    expect(invited.code).toBe("invalid_input");
  });

  it("pauses the account after 5 wrong tries, even for the right password", async () => {
    for (let i = 0; i < 4; i += 1) {
      const error = await failure(auth.signIn({ email: MEMBER, password: "wrong-password" }));
      expect(error.details.attemptsLeft).toBe(4 - i);
    }
    const fifth = await failure(auth.signIn({ email: MEMBER, password: "wrong-password" }));
    expect(fifth).toMatchObject({ code: "rate_limited", status: 429, message: "Too many attempts. Try again in 15 minutes." });
    const right = await failure(auth.signIn({ email: MEMBER, password: MOCK_AUTH.password }));
    expect(right.code).toBe("rate_limited");
  });

  it("resets the count after a correct sign-in", async () => {
    await failure(auth.signIn({ email: MEMBER, password: "wrong-password" }));
    await auth.signIn({ email: MEMBER, password: MOCK_AUTH.password });
    const error = await failure(auth.signIn({ email: MEMBER, password: "wrong-password" }));
    expect(error.details.attemptsLeft).toBe(4);
  });

  it("asks people with 2FA for the second step and keeps the viewer until it passes", async () => {
    setMockSettings({ viewerId: "usr_monir" });
    await expect(auth.signIn({ email: MEMBER_2FA, password: MOCK_AUTH.password })).resolves.toEqual({
      next: "two_factor",
      methods: ["app", "email"],
    });
    expect(getMockSettings().viewerId).toBe("usr_monir");
  });

  it("asks for a new password after a temporary password", async () => {
    await expect(auth.signIn({ email: MEMBER, password: MOCK_AUTH.temporaryPassword })).resolves.toEqual({ next: "change_password" });
  });

  it("fails with a server error in the error scenario", async () => {
    setMockSettings({ scenario: "error" });
    const error = await failure(auth.signIn({ email: MEMBER, password: MOCK_AUTH.password }));
    expect(error.code).toBe("server_error");
  });
});

describe("second step", () => {
  beforeEach(async () => {
    await auth.signOut();
    await auth.signIn({ email: MEMBER_2FA, password: MOCK_AUTH.password });
  });

  it("accepts the authenticator code", async () => {
    await auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "app" });
    await expect(auth.session()).resolves.toEqual({ signedIn: true });
    expect(getMockSettings().viewerId).toBe("usr_tahmina");
  });

  it("accepts the recovery code with or without the dash, in any case", async () => {
    await auth.verifyTwoFactor({ code: "abcdefgh", method: "recovery" });
    expect(getMockSettings().viewerId).toBe("usr_tahmina");
  });

  it("needs an email code to be sent before one is accepted", async () => {
    const early = await failure(auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "email" }));
    expect(early.code).toBe("invalid_input");
    await expect(auth.sendEmailCode()).resolves.toEqual({ sentTo: "ta***@big-matrix.com", resendInSeconds: 30 });
    await auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "email" });
    expect(getMockSettings().viewerId).toBe("usr_tahmina");
  });

  it("counts wrong codes and ends the attempt after 5", async () => {
    for (let i = 1; i < 5; i += 1) {
      const error = await failure(auth.verifyTwoFactor({ code: "000000", method: "app" }));
      expect(error).toMatchObject({ code: "invalid_input", details: { attemptsLeft: 5 - i } });
    }
    const last = await failure(auth.verifyTwoFactor({ code: "000000", method: "app" }));
    expect(last.code).toBe("rate_limited");
    const after = await failure(auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "app" }));
    expect(after.code).toBe("unauthenticated");
  });

  it("skips the second step next time when the device is remembered", async () => {
    await auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "app", rememberDevice: true });
    await auth.signOut();
    await expect(auth.signIn({ email: MEMBER_2FA, password: MOCK_AUTH.password })).resolves.toEqual({ next: "done" });
  });

  it("rejects a second step without a pending sign-in", async () => {
    await auth.signOut();
    const error = await failure(auth.verifyTwoFactor({ code: MOCK_AUTH.code, method: "app" }));
    expect(error.code).toBe("unauthenticated");
  });
});

describe("password reset", () => {
  it("answers the same for any well-formed email", async () => {
    await expect(auth.forgotPassword({ email: MEMBER })).resolves.toBeUndefined();
    await expect(auth.forgotPassword({ email: "nobody@example.com" })).resolves.toBeUndefined();
  });

  it("rejects a malformed email", async () => {
    const error = await failure(auth.forgotPassword({ email: "not an email" }));
    expect(error.code).toBe("invalid_input");
  });

  it("accepts the demo token and the new password then works", async () => {
    await expect(auth.checkResetToken(MOCK_AUTH.resetToken)).resolves.toEqual({ email: "ay***@big-matrix.com" });
    await auth.resetPassword({ token: MOCK_AUTH.resetToken, password: "a-brand-new-passphrase" });
    await expect(auth.signIn({ email: "ayesha@big-matrix.com", password: "a-brand-new-passphrase" })).resolves.toEqual({ next: "done" });
    const old = await failure(auth.signIn({ email: "ayesha@big-matrix.com", password: MOCK_AUTH.password }));
    expect(old.code).toBe("invalid_input");
  });

  it("rejects other tokens and short passwords", async () => {
    expect((await failure(auth.checkResetToken("old-link"))).code).toBe("not_found");
    expect((await failure(auth.resetPassword({ token: MOCK_AUTH.resetToken, password: "short" }))).code).toBe("invalid_input");
  });
});

describe("invites", () => {
  it("returns the demo invite for Ruma Begum", async () => {
    const invite = await auth.getInvite(MOCK_AUTH.inviteToken);
    expect(invite).toMatchObject({ name: "Ruma Begum", email: "ruma@big-matrix.com", roleName: "Research Assistant", entityNames: ["Lab"], level: "member" });
    expect(Date.parse(invite.expiresAt)).toBeGreaterThan(Date.now());
  });

  it("says why a link does not work", async () => {
    expect((await failure(auth.getInvite(MOCK_AUTH.expiredInviteToken))).details.reason).toBe("expired");
    expect((await failure(auth.getInvite("made-up"))).details.reason).toBe("unknown");
  });

  it("accepting signs the person in, updates the profile and uses up the link", async () => {
    await auth.signOut();
    await auth.acceptInvite({
      token: MOCK_AUTH.inviteToken,
      password: "ruma-strong-passphrase",
      profile: { displayName: "Ruma B.", title: "Research Assistant" },
    });
    expect(getMockSettings().viewerId).toBe("usr_ruma");
    await expect(auth.session()).resolves.toEqual({ signedIn: true });
    const ruma = people.find((p) => p.id === "usr_ruma");
    expect(ruma).toMatchObject({ status: "active", name: "Ruma B." });
    expect((await failure(auth.getInvite(MOCK_AUTH.inviteToken))).details.reason).toBe("used");
    // Put the fixture back for other tests.
    Object.assign(ruma ?? {}, { status: "invited", name: "Ruma Begum", title: undefined });
  });

  it("rejects a short password", async () => {
    const error = await failure(
      auth.acceptInvite({ token: MOCK_AUTH.inviteToken, password: "short", profile: { displayName: "Ruma" } }),
    );
    expect(error).toMatchObject({ code: "invalid_input", details: { password: "Use at least 12 characters." } });
  });
});

describe("two-step setup", () => {
  it("gives a secret and an otpauth URL, then 10 recovery codes for the right code", async () => {
    setMockSettings({ viewerId: "usr_misbah" });
    const setup = await auth.startTwoFactorSetup();
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.otpauthUrl).toContain(`secret=${setup.secret}`);
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\/Big-Matrix%20Ops%3Amisbah%40big-matrix\.com\?/);

    expect((await failure(auth.confirmTwoFactor({ code: "111111" }))).code).toBe("invalid_input");
    const { recoveryCodes } = await auth.confirmTwoFactor({ code: MOCK_AUTH.code });
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const code of recoveryCodes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(people.find((p) => p.id === "usr_misbah")?.twoFactorEnabled).toBe(true);
    Object.assign(people.find((p) => p.id === "usr_misbah") ?? {}, { twoFactorEnabled: false });
  });

  it("needs a setup to be started first", async () => {
    expect((await failure(auth.confirmTwoFactor({ code: MOCK_AUTH.code }))).code).toBe("conflict");
  });

  it("needs a session", async () => {
    await auth.signOut();
    expect((await failure(auth.startTwoFactorSetup())).code).toBe("unauthenticated");
  });
});

describe("changePassword", () => {
  it("finishes a temporary-password sign-in", async () => {
    await auth.signOut();
    await auth.signIn({ email: MEMBER, password: MOCK_AUTH.temporaryPassword });
    await auth.changePassword({ next: "my-new-long-password" });
    expect(getMockSettings().viewerId).toBe("usr_nadia");
    await expect(auth.session()).resolves.toEqual({ signedIn: true });
  });

  it("checks the current password when signed in normally", async () => {
    setMockSettings({ viewerId: "usr_nadia" });
    expect((await failure(auth.changePassword({ current: MOCK_WRONG_PASSWORD, next: "my-new-long-password" }))).code).toBe("invalid_input");
    expect((await failure(auth.changePassword({ next: "my-new-long-password" }))).details).toHaveProperty("current");
    await expect(auth.changePassword({ current: MOCK_AUTH.password, next: "my-new-long-password" })).resolves.toBeUndefined();
  });
});

describe("maskEmail", () => {
  it("keeps the first two letters and the domain", () => {
    expect(maskEmail("ayesha@big-matrix.com")).toBe("ay***@big-matrix.com");
  });
});
