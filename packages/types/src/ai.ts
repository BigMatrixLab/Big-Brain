export type AiImproveMode = "fix" | "polish";

export interface AiImproveInput {
  text: string;
  mode?: AiImproveMode;
}

export interface AiImproveResult {
  text: string;
  /** The model that answered. Shown in a tooltip. */
  model: string;
}

export interface AiStatus {
  /** False until an admin sets the OpenRouter key. The web app hides the button then. */
  configured: boolean;
}
