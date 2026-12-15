import type { AiImproveInput, AiImproveResult, AiStatus } from "@big-brain/types";
import type { Http } from "../http";
import { mockRead } from "../mock/transport";

/** The writing helper: fix grammar or polish a draft. */
export interface AiApi {
  /** False until an admin sets the key. The web app hides the button then. */
  status(): Promise<AiStatus>;
  improve(input: AiImproveInput): Promise<AiImproveResult>;
}

export function httpAiApi(http: Http): AiApi {
  return {
    status: () => http.get("/v1/ai"),
    improve: (input) => http.post("/v1/ai/improve", input),
  };
}

/** Offline stand-in: capitalises the first letter and adds a full stop, so the button can be clicked through. */
export function improveMock(text: string, mode: "fix" | "polish"): string {
  const t = text.trim().replace(/\s+/g, " ").replace(/\bi\b/g, "I");
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return mode === "polish" && !/[.!?]$/.test(cap) ? `${cap}.` : cap;
}

export function mockAiApi(): AiApi {
  return {
    status: () => mockRead(() => ({ configured: true })),
    improve: (input) => mockRead(() => ({ text: improveMock(input.text, input.mode ?? "fix"), model: "mock" })),
  };
}
