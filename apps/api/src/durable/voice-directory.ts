import { DurableObject } from "cloudflare:workers";
import type { VoicePresencePerson, VoiceRoomState } from "@big-brain/types";
import type { Env } from "../env";

/*
 * Who is in which voice room, for the chat list and the lounge list (one object,
 * "main"). Each VoiceRoom pushes its people here when they change (join, leave,
 * mute, camera, live; not speaking), so listing 40 rooms costs one Durable Object
 * request instead of 40. Live state only: an empty room is removed.
 */
export class VoiceDirectory extends DurableObject<Env> {
  private rooms = new Map<string, VoicePresencePerson[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<Record<string, VoicePresencePerson[]>>("rooms");
      this.rooms = new Map(Object.entries(stored ?? {}));
    });
  }

  async update(roomId: string, people: VoicePresencePerson[]): Promise<void> {
    if (people.length === 0) this.rooms.delete(roomId);
    else this.rooms.set(roomId, people);
    await this.ctx.storage.put("rooms", Object.fromEntries(this.rooms));
  }

  async read(roomIds: string[]): Promise<Record<string, VoicePresencePerson[]>> {
    return Object.fromEntries(roomIds.flatMap((id) => (this.rooms.has(id) ? [[id, this.rooms.get(id) as VoicePresencePerson[]]] : [])));
  }
}

/** Who is in a room, one entry per person (devices folded together). */
export function presence(state: Pick<VoiceRoomState, "people" | "devices">): VoicePresencePerson[] {
  return state.people.map((p) => {
    const devices = state.devices.filter((d) => d.userId === p.id);
    const live = devices.filter((d) => !d.soundElsewhere);
    return {
      ...p,
      speaking: devices.some((d) => d.speaking),
      muted: live.length > 0 && live.every((d) => d.muted),
      camera: devices.some((d) => d.camera),
      sharing: devices.some((d) => d.sharing !== null),
      devices: devices.length,
    };
  });
}
