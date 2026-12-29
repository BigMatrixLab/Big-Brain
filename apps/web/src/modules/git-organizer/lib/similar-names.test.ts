import { expect, it } from "vitest";
import { similarNames, suggestName } from "./similar-names";

const rows = (...names: string[]) => names.map((name) => ({ id: name, name }));
const groups = (...names: string[]) => similarNames(rows(...names), "BigMatrixLab").map((g) => [g.label, g.ids]);

it("groups by a shared word, whatever the case or dashes, biggest first", () => {
  expect(groups("scriptor_mobile_app", "ielts-ace-ai", "IELTS-Web", "Scriptor", "IELTS", "tic-tac-toe")).toEqual([
    ["IELTS", ["ielts-ace-ai", "IELTS-Web", "IELTS"]],
    ["Scriptor", ["scriptor_mobile_app", "Scriptor"]],
  ]);
});

it("finds a name with frontend or backend stuck to it, and plurals", () => {
  expect(groups("bshfrontend", "bshbackend", "BSHDataUpdate")).toEqual([["BSH", ["bshfrontend", "bshbackend", "BSHDataUpdate"]]]);
  expect(groups("Latex-Template", "Word-PPT-Templates")[0]?.[1]).toHaveLength(2);
});

it("joins words that pick the same repositories", () => {
  expect(groups("ExamPrepFrontend", "ExamPrepBackend")).toEqual([["Exam Prep", ["ExamPrepFrontend", "ExamPrepBackend"]]]);
});

it("ignores the organization's own words and words such as app or web", () => {
  expect(groups("Big-Brain", "Big-Matrix-Solutions", "chat-web-app", "shop-web-app")).toEqual([]);
});

it("suggests a name only when all of them share it", () => {
  expect(suggestName(rows("LungPred", "LungCTAnalysis"), "BigMatrixLab")).toBe("Lung");
  expect(suggestName(rows("LungPred", "Payment"), "BigMatrixLab")).toBe("");
  expect(suggestName(rows("Payment"), "BigMatrixLab")).toBe("Payment");
});
