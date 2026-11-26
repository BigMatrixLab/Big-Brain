import { schema } from "@big-brain/db";
import { VOICE_CHANNEL_SEEDS } from "@big-brain/api-client/modules/voice-channels-seed";
import { seedRows, type ModuleSeed } from "../../seed/types";

/** Demo voice channels: one per demo project plus two company-wide lounges, as in the api-client mock. */
export const seed: ModuleSeed = async (ctx) => [
  seedRows(
    schema.voiceRooms,
    VOICE_CHANNEL_SEEDS.map((v) => ({
      id: v.id,
      kind: "lounge" as const,
      conversationId: null,
      name: v.name,
      projectId: v.projectId,
      entityScope: v.entityScope,
      position: v.position,
      enabled: true,
      mode: "voice" as const,
      createdAt: ctx.fixtureNow,
      updatedAt: ctx.fixtureNow,
      createdBy: "usr_rafi",
    })),
  ),
];
