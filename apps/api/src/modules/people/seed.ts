import { schema } from "@big-brain/db";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { userAgentFor } from "./ua";

// Demo data for the people module, from the api-client mock fixtures (modules/auth.ts MOCK_AUTH and
// modules/people.ts SESSION_SEEDS). Accounts, roles, entities and 2FA come from seed/accounts.ts.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type SessionSeed = [deviceName: string, browser: string, city: string, ip: string, lastActiveHours: number, signedInHours: number];

/** Other devices each person is signed in on. Same devices, cities and times as the mock. */
const SESSION_SEEDS: Record<string, SessionSeed[]> = {
  usr_monir: [
    ["Mac", "Safari 19", "Dhaka", "103.48.16.34", -0.2, -120],
    ["iPhone", "Safari 19", "Dhaka", "37.111.204.12", -6, -400],
  ],
  usr_tanvir: [
    ["Windows PC", "Chrome 131", "Dhaka", "103.48.16.21", 0, -26],
    ["iPhone", "Safari 19", "Dhaka", "37.111.204.9", -3, -300],
    ["iPad", "Safari 19", "Chattogram", "103.230.105.7", -75, -500],
  ],
  usr_farhan: [
    ["Ubuntu PC", "Firefox 133", "Dhaka", "103.48.16.40", 0, -50],
    ["Android phone", "Chrome 131", "Dhaka", "37.111.198.33", -1.5, -200],
  ],
  usr_rafi: [["Windows PC", "Edge 131", "Dhaka", "103.48.16.55", -0.5, -30]],
  usr_sadia: [["Windows PC", "Chrome 131", "Dhaka", "103.48.16.61", -2, -48]],
  usr_ayesha: [
    ["Mac", "Chrome 131", "Gazipur", "103.112.52.8", -1, -80],
    ["Android phone", "Chrome 131", "Gazipur", "37.111.200.14", -9, -260],
  ],
  usr_tahmina: [["Windows PC", "Chrome 131", "Gazipur", "103.112.52.11", -4, -90]],
  usr_nadia: [["Android phone", "Chrome 131", "Gazipur", "37.111.200.20", -0.3, -150]],
  usr_misbah: [
    ["Windows PC", "Chrome 131", "Dhaka", "103.48.16.70", 0, -28],
    ["Android phone", "Chrome 131", "Dhaka", "37.111.198.71", -5, -210],
  ],
  usr_imran: [["Ubuntu PC", "Chrome 131", "Dhaka", "103.48.16.72", -20, -30]],
  usr_karim: [["Mac", "Safari 19", "Dhaka", "103.48.16.80", -27, -240]],
};

export const seed: ModuleSeed = async (ctx) => {
  const now = ctx.now;

  const sessions = await Promise.all(
    Object.entries(SESSION_SEEDS).flatMap(([userId, list]) =>
      list.map(async ([deviceName, browser, city, ip, lastActive, signedIn], i) => {
        const id = `ses_${userId.replace(/^usr_/, "")}_${i + 1}`;
        return {
          id,
          userId,
          // Nobody holds the token behind these rows: they only fill the Sessions list.
          tokenHash: await ctx.sha256(`seed-session:${id}`),
          stage: "active" as const,
          expiresAt: now + 30 * DAY,
          ipAddress: ip,
          userAgent: userAgentFor(deviceName, browser),
          city,
          createdAt: now + signedIn * HOUR,
          lastActiveAt: now + lastActive * HOUR,
        };
      }),
    ),
  );

  return [
    seedRows(schema.invites, [
      {
        id: "inv_demo",
        userId: "usr_ruma",
        email: "ruma@big-matrix.com",
        name: "Ruma Begum",
        roleId: "role_research_assistant",
        permissionLevel: "member",
        entityIds: ["lab"],
        tokenHash: await ctx.sha256("demo-invite"),
        expiresAt: now + 5 * DAY,
        invitedBy: "usr_tanvir",
        createdAt: now - 26 * HOUR,
      },
      {
        // For a person with no account yet: accepting creates it from the invite.
        id: "inv_admin",
        userId: "usr_shirin",
        email: "shirin@big-matrix.com",
        name: "Shirin Sultana",
        roleId: "role_project_manager",
        permissionLevel: "admin",
        entityIds: ["solutions", "lab"],
        tokenHash: await ctx.sha256("admin-invite"),
        expiresAt: now + 6 * DAY,
        invitedBy: "usr_tanvir",
        createdAt: now - 2 * HOUR,
      },
      {
        id: "inv_expired",
        userId: "usr_ruma",
        email: "ruma@big-matrix.com",
        name: "Ruma Begum",
        roleId: "role_research_assistant",
        permissionLevel: "member",
        entityIds: ["lab"],
        tokenHash: await ctx.sha256("expired-invite"),
        expiresAt: now - 2 * DAY,
        invitedBy: "usr_tanvir",
        createdAt: now - 9 * DAY,
      },
    ]),
    seedRows(schema.passwordResetTokens, [
      { id: "prt_demo", userId: "usr_ayesha", tokenHash: await ctx.sha256("demo-reset"), expiresAt: now + 7 * DAY, usedAt: null, createdAt: now },
    ]),
    seedRows(schema.sessions, sessions),
  ];
};
