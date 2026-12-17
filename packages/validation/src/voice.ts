import { z } from "zod";

// Validation schemas for voice rooms and DM calls (docs/07-api/README.md, "Voice").
// Defined without importing ./index: index re-exports this file, and a cycle would leave the helpers unset.

const idString = z.string().min(1).max(100);
/** A device id the browser makes once and keeps (localStorage). */
const deviceId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "Reload the page to get a device id.");
const sessionId = z.string().min(1).max(200);
/** Track names are "<kind>" plus an optional suffix: "mic", "camera", "screen", "screen_audio". */
const trackName = z.enum(["mic", "camera", "screen", "screen_audio"]);
const sdp = z.string().min(1).max(100_000);
const description = (type: "offer" | "answer") => z.object({ type: z.literal(type), sdp });

export const voiceRoomsQuery = z.object({
  conversationIds: z
    .string()
    .max(4000)
    .transform((v) => [...new Set(v.split(",").map((s) => s.trim()).filter(Boolean))])
    .pipe(z.array(idString).max(40, "Ask for up to 40 rooms at a time.")),
});

export const voiceJoinInput = z.object({
  deviceId,
  kind: z.enum(["laptop", "desktop", "phone", "tablet"]),
  muted: z.boolean().default(false),
  status: z.enum(["online", "idle", "dnd"]).default("online"),
});
export type VoiceJoinInput = z.infer<typeof voiceJoinInput>;

export const voicePublishInput = z.object({
  deviceId,
  sessionId,
  offer: description("offer"),
  tracks: z.array(z.object({ mid: z.string().min(1).max(20), name: trackName })).min(1).max(4),
});

export const voicePullInput = z.object({
  deviceId,
  sessionId,
  tracks: z
    .array(z.object({ deviceId, name: trackName, rid: z.enum(["f", "h", "q", "p"]).optional() }))
    .min(1)
    .max(24),
});

export const voiceRenegotiateInput = z.object({ deviceId, sessionId, answer: description("answer") });

export const voiceCloseInput = z.object({
  deviceId,
  sessionId,
  mids: z.array(z.string().min(1).max(20)).min(1).max(24),
  /** Names of this device's own tracks that stop (so others stop pulling them). */
  unpublish: z.array(trackName).max(4).default([]),
  offer: description("offer").optional(),
});

export const voiceLayerInput = z.object({ deviceId, sessionId, mid: z.string().min(1).max(20), rid: z.enum(["f", "h", "q", "p"]) });

export const voiceLeaveInput = z.object({ deviceId, everywhere: z.boolean().default(false) });

/** A project lead inviting a person into the channel's running meeting. */
export const voiceInviteInput = z.object({ userId: z.string().min(1).max(64) });

export const voiceModerationInput = z
  .object({
    action: z.enum(["mute", "disconnect", "move", "stop_share"]),
    userId: idString,
    toRoomId: idString.optional(),
  })
  .refine((v) => v.action !== "move" || !!v.toRoomId, { message: "Choose the room to move them to.", path: ["toRoomId"] });

/** POST /v1/voice/rooms/:id/stage. invite, audience and lower name the person. */
export const voiceStageInput = z
  .object({ action: z.enum(["start", "end", "invite", "audience", "lower"]), userId: idString.optional() })
  .refine((v) => v.action === "start" || v.action === "end" || !!v.userId, { message: "Choose the person.", path: ["userId"] });

const channelName = z.string().trim().min(1, "Enter a voice channel name.").max(60, "Keep the name under 60 characters.");

export const voiceRoomPatch = z
  .object({
    enabled: z.boolean().optional(),
    mode: z.enum(["voice", "music"]).optional(),
    name: channelName.optional(),
    position: z.number().int("Use a whole number for the position.").min(0).max(10_000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Change at least one setting.");

/** POST /v1/voice/lounges, the older name for a voice channel open to everyone. */
export const voiceLoungeInput = z.object({ name: channelName });

export const voiceChannelInput = z.object({
  name: channelName,
  projectId: idString.nullish(),
  entityScope: z.enum(["solutions", "lab"]).nullish(),
});
export type VoiceChannelInput = z.infer<typeof voiceChannelInput>;

/** PUT /v1/voice/rooms/:id/access: who a meeting room is for, its allow list and its block list. */
export const voiceRoomAccessInput = z
  .object({
    audience: z.enum(["everyone", "solutions", "lab", "project", "people"]),
    projectId: idString.nullish(),
    allowedIds: z.array(idString).max(500).default([]),
    blockedIds: z.array(idString).max(500).default([]),
  })
  .refine((v) => v.audience !== "project" || !!v.projectId, { message: "Choose the project.", path: ["projectId"] })
  .refine((v) => v.audience !== "people" || v.allowedIds.length > 0, { message: "Choose at least one person who may join.", path: ["allowedIds"] })
  .refine((v) => !v.allowedIds.some((id) => v.blockedIds.includes(id)), { message: "Someone cannot be both allowed and blocked.", path: ["blockedIds"] });
export type VoiceRoomAccessInput = z.infer<typeof voiceRoomAccessInput>;

export const voiceCallInput = z.object({ conversationId: idString, video: z.boolean().default(false) });

export const voiceMeInput = z.object({ doNotDisturb: z.boolean() });

/** The longest message in a voice channel's chat. */
export const VOICE_CHAT_MAX_CHARS = 500;

/** One socket message from a browser in a room. Anything else is ignored. */
export const voiceClientMessage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("state"),
    muted: z.boolean().optional(),
    deafened: z.boolean().optional(),
    camera: z.boolean().optional(),
    sharing: z.object({ mode: z.enum(["detail", "motion"]), audio: z.boolean() }).nullable().optional(),
    status: z.enum(["online", "idle", "dnd"]).optional(),
  }),
  z.object({ type: z.literal("speaking"), speaking: z.boolean() }),
  z.object({ type: z.literal("take_sound") }),
  z.object({
    type: z.literal("sound"),
    /** A built-in sound, or "clip:<clipId>" for a clip from the library. */
    soundId: z.union([z.enum(["chime", "pop", "drum", "tada", "boo", "applause"]), z.string().regex(/^clip:[A-Za-z0-9_-]{1,100}$/, "Choose a clip from the library.")]),
  }),
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(VOICE_CHAT_MAX_CHARS) }),
  z.object({ type: z.literal("hand"), raised: z.boolean() }),
  z.object({ type: z.literal("away"), away: z.boolean() }),
]);

/** The soundboard's built-in sounds (short, made in the browser). */
export const VOICE_SOUND_IDS = ["chime", "pop", "drum", "tada", "boo", "applause"] as const;

// ---------- Guest meetings (decision 0021) ----------

const guestCode = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "That meeting link is not valid.");
const guestName = z
  .string()
  .trim()
  .min(1, "Enter your name.")
  .max(60, "Use 60 characters or fewer.");
const meetingTime = z.number().int().min(0).max(8_640_000_000_000_000);

export const guestMeetingCreate = z
  .object({
    title: z.string().trim().min(1, "Give the meeting a title.").max(120, "Use 120 characters or fewer."),
    startsAt: meetingTime.nullish(),
    endsAt: meetingTime.nullish(),
    /** null or omitted: no password. A string: that password. */
    password: z.string().min(4, "Use at least 4 characters.").max(64, "Use 64 characters or fewer.").nullish(),
    accessMode: z.enum(["anyone", "approval"]).default("anyone"),
    maxPeople: z.number().int().min(2).max(100).default(10),
    guestChat: z.boolean().default(true),
    joinMuted: z.boolean().default(false),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, { message: "The end must be after the start.", path: ["endsAt"] });
export type GuestMeetingCreateInput = z.infer<typeof guestMeetingCreate>;

export const guestInfoQuery = z.object({ code: guestCode });

export const guestJoinInput = z.object({
  code: guestCode,
  name: guestName,
  password: z.string().max(64).optional(),
  /** Cloudflare Turnstile's answer, when the meeting page showed the check. */
  turnstileToken: z.string().max(2048).optional(),
  /** Set when the guest is already waiting or admitted (a retry or a reload); omitted for a first request. */
  guestToken: z.string().max(600).optional(),
});
export type GuestJoinInput = z.infer<typeof guestJoinInput>;

export const guestControlInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mute_all") }),
  z.object({ action: z.literal("admit_all") }),
  z.object({ action: z.literal("lock"), on: z.boolean() }),
  z.object({ action: z.literal("switch"), name: z.enum(["share", "chat", "guestMics", "guestCams"]), allowed: z.boolean() }),
  z.object({ action: z.literal("spotlight"), userId: z.string().min(1).max(100).nullable() }),
  z.object({ action: z.literal("cohost"), userId: z.string().min(1).max(100), on: z.boolean() }),
  z.object({ action: z.literal("block"), userId: z.string().min(1).max(100) }),
]);

export const guestDecisionInput = z.object({ guestId: z.string().min(1).max(100), decision: z.enum(["admit", "deny"]) });

export const guestMeetingPatch = z
  .object({
    /** A new password, or null to remove it. */
    password: z.string().min(4, "Use at least 4 characters.").max(64, "Use 64 characters or fewer.").nullable().optional(),
    /** A new link: the old one stops working. */
    regenerateLink: z.boolean().optional(),
  })
  .refine((v) => v.password !== undefined || v.regenerateLink === true, { message: "Choose what to change." });

export const guestInviteInput = z.object({
  emails: z.array(z.string().trim().toLowerCase().email("Enter a valid email address.").max(200)).min(1, "Add at least one email address.").max(20, "Invite up to 20 people at a time."),
  includePassword: z.boolean().default(true),
  note: z.string().trim().max(500, "Use 500 characters or fewer.").optional(),
});
