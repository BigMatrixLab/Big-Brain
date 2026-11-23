import { DurableObject } from "cloudflare:workers";

/*
 * Placeholders for the voice room Durable Objects that live on the deployed Worker
 * (branch misbah/work, migrations v2 and v3). This branch does not have voice rooms yet,
 * but Cloudflare only accepts a deploy that still exports every class the live Worker
 * created, unless those classes are deleted, which would erase their stored data.
 * These keep the data in place and answer 410 until the voice code is merged here.
 */

function gone(): Response {
  return new Response(JSON.stringify({ error: { code: "not_found", message: "Voice rooms are not available in this version." } }), {
    status: 410,
    headers: { "content-type": "application/json" },
  });
}

export class VoiceRoom extends DurableObject {
  override async fetch(): Promise<Response> {
    return gone();
  }
}

export class VoiceLine extends DurableObject {
  override async fetch(): Promise<Response> {
    return gone();
  }
}

export class VoiceDirectory extends DurableObject {
  override async fetch(): Promise<Response> {
    return gone();
  }
}
