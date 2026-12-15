import { describe, expect, it } from "vitest";
import { quickReplies } from "./quick-replies";

describe("quickReplies", () => {
  it.each([
    ["Thanks for the update", ["You're welcome", "Anytime"]],
    ["Are you free today?", ["Yes", "No"]],
    ["When can you send it?", ["Give me a few minutes", "Will update you soon"]],
    ["Please review my card", ["On it", "Okay"]],
    ["The deploy is done", ["Great, thanks", "Nice work"]],
    ["Standup is at 11", ["Okay", "Thanks"]],
  ])("%s", (text, expected) => expect(quickReplies(text)).toEqual(expected));
});
