import type { VoiceEntityScope } from "@big-brain/types";
import { projectSeeds } from "../mock/fixtures";

/*
 * Demo voice channels, shared by the mock and the API seed (apps/api/src/modules/voice/seed.ts)
 * so both show the same rooms: one per demo project, plus two company-wide lounges.
 */

export interface VoiceChannelSeed {
  id: string;
  name: string;
  projectId: string | null;
  entityScope: VoiceEntityScope | null;
  position: number;
  /** Only the people on llowed (plus Admins and Superadmins) use it. */
  inviteOnly?: boolean;
  allowed?: string[];
  /** Kept out whatever the audience. */
  blocked?: string[];
}

const byName = [...projectSeeds].sort((a, b) => a.name.localeCompare(b.name));

export const VOICE_CHANNEL_SEEDS: VoiceChannelSeed[] = [
  ...byName.map((p, i) => ({ id: `lng_${p.id.slice(4)}`, name: p.name, projectId: p.id, entityScope: p.entityId, position: i })),
  { id: "lng_lab", name: "Lab lounge", projectId: null, entityScope: null, position: 0 },
  { id: "lng_solutions", name: "Solutions lounge", projectId: null, entityScope: null, position: 1 },
];

/** The demo project's voice channel id: "prj_scriptor" to "lng_scriptor". */
export const voiceChannelOf = (projectId: string): string => `lng_${projectId.slice(4)}`;
