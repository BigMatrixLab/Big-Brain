/**
 * Expense categories and member expense accounts (feature plan, Finance).
 * The five categories follow the finance sheet: Data collection, Transportation,
 * Equipment, Salary and Others. Budget heads map onto them for project reports.
 * Money is integer poisha throughout.
 */

export const EXPENSE_CATEGORIES = ["data_collection", "transportation", "equipment", "salary", "other"] as const;
export type ExpenseCategoryKey = (typeof EXPENSE_CATEGORIES)[number];

/** What a member may ask money for. Salary is paid separately, never through a request. */
export const REQUEST_CATEGORIES = ["data_collection", "transportation", "equipment", "other"] as const;
export type RequestCategoryKey = (typeof REQUEST_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategoryKey, string> = {
  data_collection: "Data collection",
  transportation: "Transportation",
  equipment: "Equipment",
  salary: "Salary",
  other: "Others",
};

/** Lower-case head names: the current budget heads and the finance sheet's own category names. */
const HEAD_CATEGORY: Record<string, ExpenseCategoryKey> = {
  salary: "salary",
  "ra salary": "salary",
  equipment: "equipment",
  travel: "transportation",
  transportation: "transportation",
  "field work": "data_collection",
  "data collection": "data_collection",
};

/** The sheet category a budget head reports under. Software, Office, Others and anything new count as Others. */
export function categoryOfHead(head: string | null | undefined): ExpenseCategoryKey {
  return (head && HEAD_CATEGORY[head.trim().toLowerCase()]) || "other";
}

const CATEGORY_HEAD: Record<RequestCategoryKey, "Field work" | "Travel" | "Equipment" | null> = {
  data_collection: "Field work",
  transportation: "Travel",
  equipment: "Equipment",
  other: null,
};

/** The budget head a request category suggests when paying it, or null to let Finance choose. */
export function headOfCategory(category: RequestCategoryKey): "Field work" | "Travel" | "Equipment" | null {
  return CATEGORY_HEAD[category];
}

/** A category from a stored value, falling back to the suggested head for older rows. */
export function requestCategoryOf(stored: string | null | undefined, suggestedHead: string | null | undefined): RequestCategoryKey {
  if (stored && (REQUEST_CATEGORIES as readonly string[]).includes(stored)) return stored as RequestCategoryKey;
  const fromHead = categoryOfHead(suggestedHead);
  return fromHead === "salary" ? "other" : fromHead;
}

export function emptyCategoryTotals(): Record<ExpenseCategoryKey, number> {
  return { data_collection: 0, transportation: 0, equipment: 0, salary: 0, other: 0 };
}

/** One summed group of expenses: a project (or none) and a budget head name. */
export interface SpendingInput {
  projectId: string | null;
  head: string | null;
  amountPoisha: number;
}

export interface ProjectSpendingRow<P> {
  project: P | null;
  byCategory: Record<ExpenseCategoryKey, number>;
  totalPoisha: number;
}

/**
 * Expenses per project, split into the sheet categories. Projects A to Z, then the
 * row for expenses without a project. Ids `projectOf` does not know count as no project.
 */
export function spendingByProject<P extends { id: string; name: string }>(rows: readonly SpendingInput[], projectOf: (id: string) => P | null): ProjectSpendingRow<P>[] {
  const groups = new Map<string, ProjectSpendingRow<P>>();
  for (const row of rows) {
    const project = row.projectId ? projectOf(row.projectId) : null;
    const key = project?.id ?? "";
    let entry = groups.get(key);
    if (!entry) {
      entry = { project, byCategory: emptyCategoryTotals(), totalPoisha: 0 };
      groups.set(key, entry);
    }
    entry.byCategory[categoryOfHead(row.head)] += row.amountPoisha;
    entry.totalPoisha += row.amountPoisha;
  }
  return [...groups.values()].sort((a, b) => {
    if (a.project && b.project) return a.project.name.localeCompare(b.project.name);
    return a.project ? -1 : b.project ? 1 : 0;
  });
}

export interface AccountTotals {
  /** Approved plus paid: what the person is owed in all. */
  totalPoisha: number;
  /** Already paid out. */
  paidPoisha: number;
  /** Approved, not paid yet. */
  duePoisha: number;
  /** Approved or paid requests counted. */
  requests: number;
}

export function emptyAccountTotals(): AccountTotals {
  return { totalPoisha: 0, paidPoisha: 0, duePoisha: 0, requests: 0 };
}

/**
 * Adds one request to an account. Only approved (due) and paid requests count;
 * pending, rejected and withdrawn requests change nothing. Returns true when it counted.
 */
export function addToAccount(totals: AccountTotals, status: string, amountPoisha: number, count = 1): boolean {
  if (status === "approved") totals.duePoisha += amountPoisha;
  else if (status === "paid") totals.paidPoisha += amountPoisha;
  else return false;
  totals.totalPoisha += amountPoisha;
  totals.requests += count;
  return true;
}

export interface AccountRequest<Person, P> {
  person: Person;
  /** Null when the request was not for a project (Other). */
  project: P | null;
  status: string;
  amountPoisha: number;
  /** How many requests this input sums, when it is a pre-grouped sum. Defaults to 1. */
  count?: number;
}

export type AccountRow<Person, P> = AccountTotals & { person: Person; project: P | null };

/**
 * Member expense accounts: one row per person and project with total, paid and due,
 * plus the grand totals. Rows sort by project (A to Z, Other last), then by person.
 * Requests that are not approved or paid are left out.
 */
export function expenseAccounts<Person extends { id: string; name: string }, P extends { id: string; name: string }>(
  requests: readonly AccountRequest<Person, P>[],
): { rows: AccountRow<Person, P>[]; totals: AccountTotals } {
  const groups = new Map<string, AccountRow<Person, P>>();
  const totals = emptyAccountTotals();
  for (const r of requests) {
    if (r.status !== "approved" && r.status !== "paid") continue;
    const key = `${r.project?.id ?? ""}\u0000${r.person.id}`;
    let row = groups.get(key);
    if (!row) {
      row = { person: r.person, project: r.project, ...emptyAccountTotals() };
      groups.set(key, row);
    }
    addToAccount(row, r.status, r.amountPoisha, r.count);
    addToAccount(totals, r.status, r.amountPoisha, r.count);
  }
  const rows = [...groups.values()].sort((a, b) => {
    if (a.project && b.project) return a.project.name.localeCompare(b.project.name) || a.person.name.localeCompare(b.person.name);
    if (a.project || b.project) return a.project ? -1 : 1;
    return a.person.name.localeCompare(b.person.name);
  });
  return { rows, totals };
}
