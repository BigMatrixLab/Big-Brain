import type { BudgetHeadName, EntityId, Fund, FundInput } from "@big-brain/types";
import type { Http } from "../http";
import { people, projectSeeds } from "../mock/fixtures";
import { conflict, invalid, mockWrite, newId, notFound, requireLevel } from "../mock/transport";
import type { FinanceStore, FundRowMock } from "./finance";

/** Creating a fund (grant) and changing its details, people and budget per category. Superadmin only. */
export interface FundWriteApi {
  /** Adds a fund. Without heads it gets the finance sheet's five: RA salary, Equipment, Data collection, Transportation, Others. Audited. */
  createFund(input: FundInput): Promise<Fund>;
  /** Changes a fund's details. Heads with an id change; heads without one are added; none are removed. A new code numbers unnumbered expenses. Audited. */
  updateFund(id: string, input: FundInput): Promise<Fund>;
}

const SHEET_HEADS: BudgetHeadName[] = ["RA salary", "Equipment", "Data collection", "Transportation", "Others"];
const MANAGE = "Only Superadmins can add or change funds.";

export interface FundWriteDeps {
  store: () => FinanceStore;
  toFund: (row: FundRowMock) => Fund;
  numberMissing: (transactions: FinanceStore["transactions"], fundId: string, code: string) => void;
}

/** The same checks as the API's fundInput schema and reference checks. */
function checked(input: FundInput, store: FinanceStore, fundId?: string): FundInput & { code: string | null } {
  const name = input.name.trim();
  if (name.length < 2) invalid("Enter the project title.", { name: "required" });
  if (!input.source.trim()) invalid("Enter the funder or source, like \"ICT Division\".", { source: "required" });
  if (!Number.isSafeInteger(input.totalPoisha) || input.totalPoisha < 0) invalid("The award cannot be negative.", { totalPoisha: "min" });
  if (input.endsOn < input.startsOn) invalid("The end date must be on or after the start date.", { endsOn: "order" });
  const code = input.code?.trim().toUpperCase() || null;
  if (code && !/^[A-Z0-9]{2,8}$/.test(code)) invalid("Use 2 to 8 letters or digits, like HT.", { code: "format" });
  if (code && store.funds.some((f) => f.code === code && f.id !== fundId)) conflict(`The code ${code} is already used by another fund. Pick another.`);
  if (input.projectId && !projectSeeds.some((p) => p.id === input.projectId)) invalid("Pick a project from the list.", { projectId: "not_found" });
  const ids = [input.piUserId ?? "", ...(input.assistantIds ?? [])].filter(Boolean);
  if (ids.some((id) => !people.some((p) => p.id === id && p.status === "active"))) invalid("Pick the PI and assistants from the people list.", { people: "not_found" });
  if (new Set(input.assistantIds ?? []).size !== (input.assistantIds ?? []).length) invalid("Each person appears once.", { assistantIds: "duplicate" });
  const salaries = Object.entries(input.assistantSalaries ?? {});
  if (salaries.some(([, v]) => v !== null && (!Number.isSafeInteger(v) || v < 0))) invalid("A salary cannot be negative.", { assistantSalaries: "min" });
  if (input.assistantIds && salaries.some(([id]) => !input.assistantIds?.includes(id))) invalid("Set salaries only for the assigned RAs.", { assistantSalaries: "not_assigned" });
  const heads = (input.heads ?? []).map((h) => h.name);
  if (new Set(heads).size !== heads.length) invalid("Each category appears once.", { heads: "duplicate" });
  if ((input.heads ?? []).some((h) => !Number.isSafeInteger(h.allocatedPoisha) || h.allocatedPoisha < 0)) invalid("A budget cannot be negative.", { heads: "min" });
  return { ...input, name, code };
}

/** Salaries for the RAs on the list only, without blanks. */
function salariesFor(assistantIds: string[], salaries: Record<string, number | null | undefined>): Record<string, number> {
  return Object.fromEntries(assistantIds.filter((id) => typeof salaries[id] === "number").map((id) => [id, salaries[id] as number]));
}

function rowFrom(id: string, input: ReturnType<typeof checked>, assistantIds: string[], assistantSalaries: Record<string, number> = {}): FundRowMock {
  return {
    id,
    name: input.name,
    type: input.type,
    source: input.source.trim(),
    entityId: input.entityId as EntityId,
    totalPoisha: input.totalPoisha,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    status: input.status ?? "active",
    code: input.code,
    projectId: input.projectId ?? null,
    piUserId: input.piUserId ?? null,
    piName: input.piUserId ? null : input.piName?.trim() || null,
    assistantIds,
    assistantSalaries,
    awardId: input.awardId?.trim() || null,
  };
}

export function mockFundWriteApi(deps: FundWriteDeps): FundWriteApi {
  return {
    createFund: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", MANAGE);
        const s = deps.store();
        const ok = checked(input, s);
        const id = newId("fund");
        const assistants = ok.assistantIds ?? [];
        const row = rowFrom(id, ok, assistants, salariesFor(assistants, ok.assistantSalaries ?? {}));
        s.funds.push(row);
        const heads = ok.heads?.length ? ok.heads : SHEET_HEADS.map((name) => ({ name, allocatedPoisha: 0 }));
        for (const h of heads) s.heads.push({ id: newId("head"), fundId: id, name: h.name, allocatedPoisha: h.allocatedPoisha });
        return deps.toFund(row);
      }),
    updateFund: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", MANAGE);
        const s = deps.store();
        const index = s.funds.findIndex((f) => f.id === id);
        const old = s.funds[index];
        if (!old) notFound("That fund");
        const ok = checked(input, s, id);
        const assistants = ok.assistantIds ?? old.assistantIds;
        // Salaries left out: each RA who stays keeps the salary they had.
        const row = rowFrom(id, ok, assistants, salariesFor(assistants, ok.assistantSalaries ?? old.assistantSalaries));
        for (const h of ok.heads ?? []) {
          const match = s.heads.find((e) => e.fundId === id && (h.id ? e.id === h.id : e.name === h.name));
          if (h.id && !match) invalid("That category is not in this fund. Reload and try again.", { heads: "not_found" });
          if (match) {
            match.name = h.name;
            match.allocatedPoisha = h.allocatedPoisha;
          } else {
            s.heads.push({ id: newId("head"), fundId: id, name: h.name, allocatedPoisha: h.allocatedPoisha });
          }
        }
        s.funds[index] = row;
        if (row.code) deps.numberMissing(s.transactions, id, row.code);
        return deps.toFund(row);
      }),
  };
}

const enc = encodeURIComponent;

export function httpFundWriteApi(http: Http): FundWriteApi {
  return {
    createFund: (input) => http.post("/v1/funds", input),
    updateFund: (id, input) => http.patch(`/v1/funds/${enc(id)}`, input),
  };
}
