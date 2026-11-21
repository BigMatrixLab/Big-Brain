import type { IceServer, SessionDescriptionInit } from "@big-brain/types";
import type { Env } from "../../env";
import { HttpError } from "../../common/errors";

/*
 * Cloudflare Realtime SFU and TURN over HTTPS (docs/12-deployment/voice.md;
 * API 2024-05-21: https://developers.cloudflare.com/realtime/sfu/https-api/).
 * The Worker only forwards session descriptions; media never passes through it.
 * Each call here is one subrequest.
 */

const DEFAULT_API = "https://rtc.live.cloudflare.com/v1";
/** TURN credentials and socket tokens live 10 minutes (plan, section 10). */
export const CREDENTIAL_TTL_S = 600;

export interface VoiceConfig {
  appId: string;
  appToken: string;
  turnKeyId: string;
  turnToken: string;
  api: string;
}

/** Voice is on only when the switch is "true" and every value is set. Otherwise nothing tries to connect. */
export function voiceConfig(env: Env): VoiceConfig | null {
  if (env.VOICE_ENABLED !== "true") return null;
  const { REALTIME_APP_ID: appId, REALTIME_APP_TOKEN: appToken, TURN_KEY_ID: turnKeyId, TURN_KEY_API_TOKEN: turnToken } = env;
  if (!appId || !appToken || !turnKeyId || !turnToken) return null;
  return { appId, appToken, turnKeyId, turnToken, api: env.REALTIME_API_URL ?? DEFAULT_API };
}

export function requireVoiceConfig(env: Env): VoiceConfig {
  const config = voiceConfig(env);
  if (!config) throw new HttpError("conflict", "Voice is not set up yet. A Superadmin can turn it on.", 409, { reason: "not_configured" });
  return config;
}

interface RealtimeTrack {
  location?: "local" | "remote";
  mid?: string;
  sessionId?: string;
  trackName?: string;
  simulcast?: { preferredRid?: string; priorityOrdering?: "none" | "asciibetical"; ridNotAvailable?: "none" | "asciibetical" };
  errorCode?: string;
  errorDescription?: string;
}

interface RealtimeResponse {
  sessionId?: string;
  sessionDescription?: SessionDescriptionInit;
  requiresImmediateRenegotiation?: boolean;
  tracks?: RealtimeTrack[];
  errorCode?: string;
  errorDescription?: string;
}

const unavailable = () => new HttpError("server_error", "The voice service did not answer. Try again in a moment.", 502);

async function call(config: VoiceConfig, method: "POST" | "PUT", path: string, body?: unknown): Promise<RealtimeResponse> {
  let res: Response;
  try {
    res = await fetch(`${config.api}/apps/${config.appId}${path}`, {
      method,
      headers: { authorization: `Bearer ${config.appToken}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw unavailable();
  }
  const data = (await res.json().catch(() => null)) as RealtimeResponse | null;
  if (!res.ok || !data || data.errorCode) {
    // Never pass Cloudflare's own text to the browser; log the code only.
    console.error("Realtime API error", res.status, data?.errorCode ?? "no body");
    throw unavailable();
  }
  return data;
}

export async function newSession(config: VoiceConfig): Promise<string> {
  const data = await call(config, "POST", "/sessions/new");
  if (!data.sessionId) throw unavailable();
  return data.sessionId;
}

/** Publishes this device's tracks: the browser's offer in, Cloudflare's answer out. */
export async function publishTracks(config: VoiceConfig, sessionId: string, offer: SessionDescriptionInit, tracks: { mid: string; name: string }[]): Promise<SessionDescriptionInit> {
  const data = await call(config, "POST", `/sessions/${sessionId}/tracks/new`, {
    sessionDescription: offer,
    tracks: tracks.map((t) => ({ location: "local", mid: t.mid, trackName: t.name })),
  });
  if (!data.sessionDescription) throw unavailable();
  return data.sessionDescription;
}

/** Pulls other devices' tracks into this session. Cloudflare answers with an offer when renegotiation is needed. */
export async function pullTracks(
  config: VoiceConfig,
  sessionId: string,
  tracks: { sessionId: string; trackName: string; rid?: string }[],
): Promise<{ offer: SessionDescriptionInit | null; tracks: RealtimeTrack[] }> {
  const data = await call(config, "POST", `/sessions/${sessionId}/tracks/new`, {
    tracks: tracks.map((t) => ({
      location: "remote",
      sessionId: t.sessionId,
      trackName: t.trackName,
      ...(t.rid ? { simulcast: { preferredRid: t.rid, priorityOrdering: "asciibetical", ridNotAvailable: "asciibetical" } } : {}),
    })),
  });
  return { offer: data.requiresImmediateRenegotiation && data.sessionDescription ? data.sessionDescription : null, tracks: data.tracks ?? [] };
}

export async function renegotiate(config: VoiceConfig, sessionId: string, answer: SessionDescriptionInit): Promise<void> {
  await call(config, "PUT", `/sessions/${sessionId}/renegotiate`, { sessionDescription: answer });
}

export async function closeTracks(config: VoiceConfig, sessionId: string, mids: string[], offer?: SessionDescriptionInit): Promise<SessionDescriptionInit | null> {
  const data = await call(config, "PUT", `/sessions/${sessionId}/tracks/close`, {
    tracks: mids.map((mid) => ({ mid })),
    force: offer === undefined,
    ...(offer ? { sessionDescription: offer } : {}),
  });
  return data.sessionDescription ?? null;
}

/** Switches a pulled simulcast track to another layer ("f" full, "h" half, "q" quarter, "p" stream preview). */
export async function setLayer(config: VoiceConfig, sessionId: string, mid: string, rid: string): Promise<void> {
  await call(config, "PUT", `/sessions/${sessionId}/tracks/update`, {
    tracks: [{ location: "remote", mid, simulcast: { preferredRid: rid, priorityOrdering: "asciibetical", ridNotAvailable: "asciibetical" } }],
  });
}

/** Short-lived TURN credentials (Cloudflare TURN, relays over 443 when a network blocks WebRTC). */
export async function iceServers(config: VoiceConfig): Promise<IceServer[]> {
  let res: Response;
  try {
    res = await fetch(`${config.api}/turn/keys/${config.turnKeyId}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.turnToken}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_S }),
    });
  } catch {
    throw unavailable();
  }
  const data = (await res.json().catch(() => null)) as { iceServers?: IceServer[] } | null;
  if (!res.ok || !data?.iceServers) {
    console.error("TURN API error", res.status);
    throw unavailable();
  }
  // Port 53 addresses time out in browsers without trickle ICE (Cloudflare's note).
  return data.iceServers.map((s) => ({ ...s, urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)) }));
}
