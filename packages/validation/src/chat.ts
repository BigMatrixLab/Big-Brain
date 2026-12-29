import { z } from "zod";

// Validation schemas for the chat module. Messages say how to fix the problem.

export const MESSAGE_MAX_CHARS = 4000;
export const MAX_ATTACHMENTS = 10;
const IMAGE_MAX_PX = 20000;

const messageText = z.string().max(MESSAGE_MAX_CHARS, "Messages can be up to 4,000 characters. Split it into two.");

export const chatAttachmentInput = z.object({
  name: z.string().min(1, "Name the file.").max(200, "Use a shorter file name."),
  sizeBytes: z.number().int().positive("The file is empty."),
  mimeType: z.string().max(120),
  width: z.number().int("Width must be a whole number.").min(1).max(IMAGE_MAX_PX).optional(),
  height: z.number().int("Height must be a whole number.").min(1).max(IMAGE_MAX_PX).optional(),
});

/** GIFs may only come from the GIF library's own hosts, so a sender cannot point a message at any web address. */
export const GIF_HOST = /^https:\/\/(media\d*|i)\.giphy\.com\//;
const gifUrl = z.string().max(500).regex(GIF_HOST, "Choose a GIF from the library.");

export const sendGifInput = z.object({
  id: z.string().min(1).max(100),
  title: z.string().max(200),
  url: gifUrl,
  previewUrl: gifUrl,
  width: z.number().int().min(1).max(4000),
  height: z.number().int().min(1).max(4000),
});

export const POLL_MAX_OPTIONS = 10;

export const sendPollInput = z.object({
  question: z.string().trim().min(1, "Write the question.").max(200, "Keep the question under 200 characters."),
  options: z
    .array(z.string().trim().min(1, "Fill in or remove the empty option.").max(100, "Keep each option under 100 characters."))
    .min(2, "Add at least two options.")
    .max(POLL_MAX_OPTIONS, "A poll can have up to 10 options."),
  multiple: z.boolean(),
  durationMinutes: z.number().int().min(5, "A poll must stay open at least 5 minutes.").max(60 * 24 * 30, "A poll can stay open up to 30 days.").nullable(),
});

export const pollVoteInput = z.object({
  /** Option positions. Empty removes the person's vote. */
  options: z.array(z.number().int().min(0).max(POLL_MAX_OPTIONS - 1)).max(POLL_MAX_OPTIONS),
});

export const linkPreviewQuery = z.object({ url: z.string().url().max(2000) });

export const gifQuery = z.object({
  q: z.string().max(100).default(""),
  offset: z.coerce.number().int().min(0).max(4000).default(0),
});

export const sendMessageInput = z
  .object({
    text: messageText,
    attachments: z.array(chatAttachmentInput).max(MAX_ATTACHMENTS, "Attach up to 10 files per message.").optional(),
    threadRootId: z.string().min(1).max(200).optional(),
    alsoInChannel: z.boolean().optional(),
    /** Answers this message in the channel. */
    replyToId: z.string().min(1).max(200).optional(),
    clientId: z.string().min(1).max(100).optional(),
    clipId: z.string().min(1).max(100).optional(),
    gif: sendGifInput.optional(),
    poll: sendPollInput.optional(),
    /** Secret message: the people who may see it. The sender always can. */
    secretTo: z.array(z.string().min(1).max(100)).min(1, "Choose at least one person.").max(100).optional(),
    /** Urgent: notifies everyone who can see it, whatever their notification level. Five a day. */
    urgent: z.boolean().optional(),
  })
  .refine((v) => v.text.trim().length > 0 || (v.attachments?.length ?? 0) > 0 || Boolean(v.clipId) || Boolean(v.gif) || Boolean(v.poll), {
    path: ["text"],
    message: "Write a message, attach a file or choose a clip or GIF.",
  });

export const editMessageInput = z.object({ text: messageText });

export const reactionInput = z.object({
  emoji: z.string().min(1, "Pick an emoji.").max(16, "Pick an emoji."),
});

export const messagesQuery = z.object({ before: z.string().min(1).max(200).optional() });

export const chatSearchQuery = z.object({ q: z.string().max(200).default("") });

export const createConversationInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("dm"),
    personIds: z.array(z.string().min(1).max(100)).min(1, "Pick at least one person.").max(8, "A group message can have up to 9 people. Make a channel for more."),
  }),
  z.object({
    kind: z.literal("channel"),
    name: z.string().max(80),
    topic: z.string().max(200, "Keep the topic under 200 characters.").optional(),
    private: z.boolean(),
    memberIds: z.array(z.string().min(1).max(100)).max(500),
  }),
]);

export const conversationMeInput = z
  .object({ muted: z.boolean().optional(), notifyLevel: z.enum(["all", "mentions", "nothing"]).optional(), clearClutter: z.boolean().optional() })
  .refine((v) => v.muted !== undefined || v.notifyLevel !== undefined || v.clearClutter !== undefined, { message: "Send muted, notifyLevel or clearClutter." });

const categoryName = z.string().trim().min(1, "Name the category.").max(40, "Keep the name under 40 characters.");

/** POST /v1/chat/categories and PATCH /v1/chat/categories/:id */
export const chatCategoryInput = z.object({ name: categoryName });

/** PUT /v1/chat/categories/order: every category id in the new order. */
export const chatCategoryOrderInput = z.object({ ids: z.array(z.string().min(1).max(120)).min(1).max(300) });

/** PUT /v1/chat/categories/:id/channels: the channels the category holds, in order. */
export const chatCategoryPlacementInput = z.object({
  text: z.array(z.string().min(1).max(120)).max(300),
  voice: z.array(z.string().min(1).max(120)).max(300),
});

export type SendMessageBody = z.infer<typeof sendMessageInput>;
export type CreateConversationBody = z.infer<typeof createConversationInput>;

/** Remind me about a message (give `messageId`) or about a note. The time is checked against the clock by the server. */
export const chatReminderInput = z
  .object({
    messageId: z.string().min(1).max(200).optional(),
    note: z.string().trim().max(200, "Keep the note under 200 characters.").optional(),
    remindAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date and time."),
  })
  .refine((v) => Boolean(v.messageId) || Boolean(v.note), { path: ["note"], message: "Write what to be reminded about, or choose a message." });

/** Schedule a text message. The time is checked against the clock by the server. */
export const scheduleMessageInput = z.object({
  text: z.string().trim().min(1, "Write the message to send.").max(MESSAGE_MAX_CHARS, "Messages can be up to 4,000 characters. Split it into two."),
  sendAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date and time."),
});

const groupHandle = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{1,29}$/, "Use 2 to 30 lowercase letters, numbers, dashes or underscores, for example lab-team.")
  .refine((v) => !["everyone", "here", "channel"].includes(v), "That name is kept for everyone. Pick another.");

/** Create a user group: a name, the handle people type after "@", and its members. */
export const userGroupCreateInput = z.object({
  name: z.string().trim().min(1, "Name the group.").max(60, "Keep the name under 60 characters."),
  handle: groupHandle,
  memberIds: z.array(z.string().min(1).max(100)).max(200, "A group can have up to 200 people."),
});

/** Change a group's name or its members (the handle stays). */
export const userGroupUpdateInput = z
  .object({
    name: z.string().trim().min(1, "Name the group.").max(60, "Keep the name under 60 characters.").optional(),
    memberIds: z.array(z.string().min(1).max(100)).max(200, "A group can have up to 200 people.").optional(),
  })
  .refine((v) => v.name !== undefined || v.memberIds !== undefined, "Change the name or the people.");
