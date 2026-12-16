import type { FeedbackResult } from "@big-brain/types";
import type { FeedbackBody } from "@big-brain/validation";
import type { Http } from "../http";
import { mockWrite } from "../mock/transport";

/** "Send feedback": adds a card to the development project's To do lane. */
export interface FeedbackApi {
  send(input: FeedbackBody): Promise<FeedbackResult>;
}

export function httpFeedbackApi(http: Http): FeedbackApi {
  return { send: (input) => http.post("/v1/feedback", input) };
}

export function mockFeedbackApi(): FeedbackApi {
  let next = 1;
  return { send: () => mockWrite(() => ({ ref: `OPS-${next++}` })) };
}
