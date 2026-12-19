import { describe, expect, it } from "vitest";
import { cardToPrompt, PROMPT_MAX_CHARS, PROMPT_MAX_COMMENTS, promptTaskBlock, type PromptCard, type PromptContext } from "./card-prompt";

const card: PromptCard = {
  ref: "SCR-42",
  title: "Fix the login timeout",
  priority: "high",
  labels: [{ name: "Bug" }, { name: "Backend" }],
  assignees: [{ name: "Nadia Karim" }, { name: "Imran Hossain" }],
  startOn: "2026-12-14",
  dueOn: "2026-12-17",
  description: "Users are signed out after 30 minutes.\n\n- check the cookie",
  checklistItems: [
    { text: "Reproduce on staging", done: true },
    { text: "Fix the refresh call", done: false },
  ],
  attachments: [{ name: "trace.har", mimeType: "application/json", sizeBytes: 1_258_291 }],
  comments: [
    { author: { name: "Imran Hossain" }, text: "Checked the cookie.", createdAt: "2026-12-16T05:00:00Z" },
    { author: { name: "Nadia Karim" }, text: "Only after 30 minutes idle.", createdAt: "2026-12-15T05:00:00Z" },
  ],
  source: null,
};
const ctx: PromptContext = { projectName: "Scriptor", laneName: "In progress", cardUrl: "https://ops.test/projects/board/?id=prj&card=SCR-42", now: Date.parse("2026-12-19T06:00:00Z") };

describe("cardToPrompt", () => {
  const text = cardToPrompt(card, ctx);

  it("writes the facts, description, checklist, attachments and comments", () => {
    expect(text).toContain("# Task SCR-42: Fix the login timeout");
    expect(text).toContain("Project: Scriptor");
    expect(text).toContain("Status: In progress");
    expect(text).toContain("Priority: High");
    expect(text).toContain("Assignees: Nadia Karim, Imran Hossain");
    expect(text).toContain("Labels: Bug, Backend");
    expect(text).toContain("## Description\nUsers are signed out after 30 minutes.");
    expect(text).toContain("## Checklist (1 of 2 done)");
    expect(text).toContain("- [x] Reproduce on staging");
    expect(text).toContain("- [ ] Fix the refresh call");
    expect(text).toContain("## Attachments (1, contents not included)");
    expect(text).toContain("- trace.har (application/json, 1.2 MB)");
    expect(text).toContain("Card: https://ops.test/projects/board/?id=prj&card=SCR-42");
  });

  it("marks an overdue card and gives Dhaka dates", () => {
    expect(text).toContain("starts Mon 14 Dec 2026");
    expect(text).toContain("due Thu 17 Dec 2026 (overdue by 2 days)");
  });

  it("does not call a finished card overdue", () => {
    expect(cardToPrompt({ ...card, done: true }, ctx)).not.toContain("overdue");
  });

  it("lists comments oldest first", () => {
    expect(text.indexOf("Only after 30 minutes idle.")).toBeLessThan(text.indexOf("Checked the cookie."));
    expect(text).toContain("## Comments (2, oldest first)");
  });

  it("ends with the task block", () => {
    expect(text.trimEnd().endsWith(promptTaskBlock("SCR-42").trimEnd())).toBe(true);
    expect(text).toContain("Do card SCR-42 end to end: plan it, then implement it");
    expect(text).toContain("Do not commit or push unless I ask.");
  });

  it("leaves out empty sections instead of printing none", () => {
    const bare = cardToPrompt({ ...card, labels: [], assignees: [], startOn: null, dueOn: null, description: "  ", checklistItems: [], attachments: [], comments: [] }, ctx);
    for (const word of ["Labels:", "Assignees:", "Dates:", "## Description", "## Checklist", "## Attachments", "## Comments"]) expect(bare).not.toContain(word);
  });

  it("names the source chat message", () => {
    const withSource = cardToPrompt({ ...card, source: { conversationName: "#dev-help" } }, { ...ctx, sourceUrl: "https://ops.test/chat/?c=x" });
    expect(withSource).toContain("Source: chat message in #dev-help (https://ops.test/chat/?c=x)");
  });

  it("keeps the newest comments and says how many were left out", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ author: { name: "A" }, text: `note ${i}`, createdAt: `2026-12-${String(i + 1).padStart(2, "0")}T05:00:00Z` }));
    const out = cardToPrompt({ ...card, comments: many }, ctx);
    expect(out).toContain(`last ${PROMPT_MAX_COMMENTS} of 14`);
    expect(out).toContain("4 earlier comments left out");
    expect(out).toContain("note 13");
    expect(out).not.toContain("note 3\n");
  });

  it("trims comments first when too long, never the description or the task", () => {
    const long = { ...card, description: "d".repeat(15_000), comments: Array.from({ length: 10 }, (_, i) => ({ author: { name: "A" }, text: "c".repeat(900), createdAt: `2026-12-${String(i + 1).padStart(2, "0")}T05:00:00Z` })) };
    const out = cardToPrompt(long, ctx);
    expect(out.length).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
    expect(out).toContain("d".repeat(15_000));
    expect(out).toContain("## Your task");
  });
});
