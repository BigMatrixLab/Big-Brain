import type {
  AddFundOpportunityFileInput,
  ApproveFundOpportunityInput,
  DayKey,
  EntityId,
  FundOpportunity,
  FundOpportunityDetail,
  FundOpportunityEvent,
  FundOpportunityFile,
  FundOpportunityFileKind,
  FundOpportunityInput,
  FundOpportunityQuery,
  FundOpportunityStage,
  FundOpportunityType,
  FundTrackerAccess,
  MoveFundOpportunityInput,
} from "@big-brain/types";
import { ApiError } from "../errors";
import { addDayKeys, dhakaDayKey, FUND_STAGE_LABEL, FUND_STAGES, fundTypeOfOpportunity, isCurrencyCode, positionAt } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW, people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { mockFinanceApi } from "./finance";

/**
 * Fund tracker: funding calls on a board, Found, Applying, Applied, then Approved (opens a fund
 * in Finance) or Rejected. Superadmins, and the people a Superadmin gives it to (`setAccess`); approving
 * stays with Superadmins. Archiving hides a card; Undo restores it.
 */
export interface FundTrackerApi {
  /** Every card that is not archived, by stage and position. */
  list(query?: FundOpportunityQuery): Promise<FundOpportunity[]>;
  create(input: FundOpportunityInput): Promise<FundOpportunity>;
  update(id: string, input: FundOpportunityInput): Promise<FundOpportunity>;
  /** Moves a card to a lane and place. Not to Approved: use `approve`. Approved cards do not move. */
  move(id: string, input: MoveFundOpportunityInput): Promise<FundOpportunity>;
  /** Approves a card and opens its fund in Finance, in one step. */
  approve(id: string, input: ApproveFundOpportunityInput): Promise<FundOpportunity>;
  archive(id: string): Promise<void>;
  restore(id: string): Promise<FundOpportunity>;
  /** A card with its files and history (newest first), for the detail panel. */
  detail(id: string): Promise<FundOpportunityDetail>;
  /** Uploads a file (the call document, a draft, the submitted application) and attaches it. */
  addFile(id: string, input: AddFundOpportunityFileInput): Promise<FundOpportunityDetail>;
  /** Detaches a file; `restoreFile` undoes it. Files are never deleted. */
  removeFile(id: string, fileId: string): Promise<FundOpportunityDetail>;
  restoreFile(id: string, fileId: string): Promise<FundOpportunityDetail>;
  /** Superadmins: who uses the Fund tracker besides Superadmins, and who it can be given to. */
  access(): Promise<FundTrackerAccess>;
  /** Superadmins: replaces that list. Takes effect at once. */
  setAccess(userIds: string[]): Promise<FundTrackerAccess>;
}

const FILE_KIND_LABEL: Record<FundOpportunityFileKind, string> = { call: "call document", draft: "draft", submitted: "submitted application", other: "file" };

const TRACKER_ONLY = "You do not have access to the Fund tracker. Ask a Superadmin to give it to you.";
const APPROVE_ONLY = "Only Superadmins can approve a call, because approving opens a fund in Finance.";
const MANAGE_ONLY = "Only Superadmins can choose who uses the Fund tracker.";

/** People a Superadmin gave the Fund tracker to (same rules as apps/api/src/modules/fund-tracker/access.ts). */
let granted = new Set<string>();

/** Whether a Superadmin gave this person the Fund tracker in the mock (People's `me` reports it). */
export function mockFundTrackerGranted(userId: string): boolean {
  return granted.has(userId);
}

function requireTracker(): void {
  const me = viewer();
  if (me.level !== "superadmin" && !granted.has(me.id)) throw new ApiError("forbidden", TRACKER_ONLY, 403);
}

function accessView(): FundTrackerAccess {
  const candidates = people.filter((p) => p.status === "active" && p.level !== "superadmin").map((p) => personRef(p.id));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return { people: candidates.filter((p) => granted.has(p.id)).sort(byName), candidates: candidates.sort(byName) };
}

// ---------- Fixtures ----------

const MOCK_TODAY: DayKey = dhakaDayKey(FIXTURE_NOW);

function addDays(day: DayKey, days: number): DayKey {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const taka = (n: number) => Math.round(n * 100);

type Seed = [id: string, stage: FundOpportunityStage, title: string, funder: string, type: FundOpportunityType, entity: EntityId, amountTaka: number, closesInDays: number | null, owner: string, extra?: Partial<FundOpportunity> & { assigneeIds?: string[] }];

const SEEDS: Seed[] = [
  ["opp_innovation9", "found", "Innovation fund, round 9", "National innovation programme", "grant", "solutions", 25_00_000, 13, "usr_rafi", { assigneeIds: ["usr_farhan", "usr_karim"] }],
  ["opp_ugc2027", "found", "University research grant 2027", "University Grants Commission", "grant", "lab", 12_00_000, 19, "usr_ayesha"],
  ["opp_fellowship", "found", "Young researcher fellowship", "ICT Division", "fellowship", "lab", 4_80_000, 59, "usr_nadia"],
  ["opp_asr", "applying", "Speech data for Bangla ASR", "EdTech innovation fund", "grant", "lab", 18_00_000, 8, "usr_tahmina", { project: { id: "prj_bangla_nlp", name: "Bangla NLP Corpus" }, assigneeIds: ["usr_nadia", "usr_ayesha", "usr_monir"] }],
  ["opp_air", "applying", "Air quality sensor network", "Climate action fund", "grant", "lab", 9_50_000, 35, "usr_ayesha", { assigneeIds: ["usr_nadia"] }],
  ["opp_rpm2", "applied", "Remote patient monitoring, phase 2", "Health research council", "grant", "lab", 22_50_000, null, "usr_monir", { appliedOn: "2026-11-10", assigneeIds: ["usr_ayesha", "usr_tahmina"] }],
  ["opp_farm", "applied", "Smart farming pilot", "Agri innovation challenge", "award", "solutions", 5_00_000, null, "usr_rafi", { appliedOn: "2026-10-30" }],
  ["opp_monsoon", "approved", "Lab research grant 2026", "ICT Division innovation grant", "grant", "lab", 45_00_000, null, "usr_monir", { appliedOn: "2025-10-12", decidedAt: "2025-12-15T06:00:00.000Z", fund: { id: "fund_lab_grant", name: "Lab research grant 2026", code: "LAB" } }],
  ["opp_hackathon", "rejected", "Digital health hackathon prize", "Health tech forum", "award", "lab", 2_00_000, null, "usr_ayesha", { appliedOn: "2026-09-02", decidedAt: "2026-10-20T06:00:00.000Z", rejectionReason: "Outside this year's focus area." }],
];

export interface OpportunityRow extends FundOpportunity {
  archivedAt: string | null;
}

/** The fixture cards. The API seed copies these, so the app looks the same on the real API. */
export function createOpportunities(): OpportunityRow[] {
  const perStage = new Map<string, number>();
  return SEEDS.map(([id, stage, title, funder, type, entityId, amount, closesIn, owner, { assigneeIds = [], ...extra } = {}]) => {
    const n = (perStage.get(stage) ?? 0) + 1;
    perStage.set(stage, n);
    return {
      id,
      title,
      funder,
      type,
      entityId,
      amountPoisha: taka(amount),
      currency: "BDT",
      closesOn: closesIn === null ? null : addDays(MOCK_TODAY, closesIn),
      link: null,
      owner: personRef(owner),
      assignees: assigneeIds.map(personRef),
      project: null,
      notes: null,
      stage,
      position: n * 1000,
      appliedOn: null,
      decidedAt: null,
      rejectionReason: null,
      fund: null,
      createdAt: "2026-09-01T04:00:00.000Z",
      archivedAt: null,
      ...extra,
    };
  });
}

let store: OpportunityRow[] | null = null;
/** History per card, newest first; cards from the fixtures start with their "Added" line. */
let events = new Map<string, FundOpportunityEvent[]>();
let attachments = new Map<string, (FundOpportunityFile & { removed: boolean })[]>();

function historyOf(r: OpportunityRow): FundOpportunityEvent[] {
  return events.get(r.id) ?? [{ id: `foh_seed_${r.id}`, action: "created", summary: `Added to ${FUND_STAGE_LABEL[r.stage]}`, actor: personRef("usr_tanvir"), at: r.createdAt }];
}

function log(r: OpportunityRow, action: FundOpportunityEvent["action"], summary: string): void {
  const list = [...historyOf(r)];
  list.unshift({ id: newId("foh"), action, summary, actor: personRef(viewer().id), at: nowIso() });
  events.set(r.id, list);
}

function detailOf(r: OpportunityRow): FundOpportunityDetail {
  const files = (attachments.get(r.id) ?? []).filter((f) => !f.removed).map(({ removed: _removed, ...f }) => f);
  return { ...publicCard(r), files, history: historyOf(r) };
}

function db(): OpportunityRow[] {
  store ??= createOpportunities();
  return store;
}

/** Puts the tracker back to its fixtures, for tests. */
export function resetMockFundTracker(): void {
  store = null;
  events = new Map();
  attachments = new Map();
  granted = new Set();
}

function publicCard(row: OpportunityRow): FundOpportunity {
  const { archivedAt: _archivedAt, ...rest } = row;
  return rest;
}

function sorted(rows: readonly OpportunityRow[]): OpportunityRow[] {
  return [...rows].sort((a, b) => FUND_STAGES.indexOf(a.stage) - FUND_STAGES.indexOf(b.stage) || a.position - b.position);
}

function row(id: string): OpportunityRow {
  return db().find((r) => r.id === id && !r.archivedAt) ?? notFound("That funding call");
}

function checkInput(input: FundOpportunityInput): void {
  if (input.title.trim().length < 2) invalid("Enter the call or programme name.", { title: "required" });
  if (!input.funder.trim()) invalid("Enter who gives the money.", { funder: "required" });
  if (!Number.isSafeInteger(input.amountPoisha) || input.amountPoisha < 0) invalid("The amount cannot be negative.", { amountPoisha: "min" });
  if (input.currency !== undefined && !isCurrencyCode(input.currency)) invalid("Pick a currency from the list.", { currency: "invalid" });
  if (input.link && !/^https?:\/\/\S+$/i.test(input.link.trim())) invalid("Enter a web address starting with https://.", { link: "format" });
  if (input.ownerId && !people.some((p) => p.id === input.ownerId && p.status === "active")) invalid("Pick the owner from the people list.", { ownerId: "not_found" });
  if (input.assigneeIds?.some((id) => !people.some((p) => p.id === id && p.status === "active"))) invalid("Pick the assignees from the people list.", { assigneeIds: "not_found" });
  if (input.projectId && !projectSeeds.some((p) => p.id === input.projectId)) invalid("Pick a project from the list.", { projectId: "not_found" });
}

function applyInput(r: OpportunityRow, input: FundOpportunityInput): void {
  r.title = input.title.trim();
  r.funder = input.funder.trim();
  r.type = input.type;
  r.entityId = input.entityId;
  r.amountPoisha = input.amountPoisha;
  r.currency = input.currency ?? "BDT";
  r.closesOn = input.closesOn ?? null;
  r.link = input.link?.trim() || null;
  r.owner = input.ownerId ? personRef(input.ownerId) : null;
  // Left out on edit: unchanged. The owner is listed apart, so never also as an assignee.
  const assignees = input.assigneeIds ?? r.assignees.map((p) => p.id);
  r.assignees = [...new Set(assignees)].filter((id) => id !== input.ownerId).map(personRef);
  const project = input.projectId ? projectSeeds.find((p) => p.id === input.projectId) : undefined;
  r.project = project ? { id: project.id, name: project.name } : null;
  r.notes = input.notes?.trim() || null;
}

function lanePositions(stage: FundOpportunityStage, except?: string): number[] {
  return db()
    .filter((r) => r.stage === stage && !r.archivedAt && r.id !== except)
    .map((r) => r.position);
}

export function mockFundTrackerApi(): FundTrackerApi {
  const finance = mockFinanceApi();
  return {
    list: (query = {}) =>
      mockList(
        () => {
          requireTracker();
          const inEntity = (r: OpportunityRow) => !query.entity || query.entity === "all" || r.entityId === query.entity;
          if (query.archived) {
            return db()
              .filter((r) => r.archivedAt && inEntity(r))
              .sort((x, y) => (y.archivedAt ?? "").localeCompare(x.archivedAt ?? ""))
              .map((r) => ({ ...publicCard(r), archivedAt: r.archivedAt }));
          }
          return sorted(db().filter((r) => !r.archivedAt && inEntity(r))).map(publicCard);
        },
        () => {
          requireTracker();
          return [];
        },
      ),
    create: (input) =>
      mockWrite(() => {
        requireTracker();
        checkInput(input);
        const stage = input.stage ?? "found";
        const r: OpportunityRow = {
          id: newId("opp"),
          title: "",
          funder: "",
          type: input.type,
          entityId: input.entityId,
          amountPoisha: 0,
          currency: "BDT",
          closesOn: null,
          link: null,
          owner: null,
          assignees: [],
          project: null,
          notes: null,
          stage,
          position: positionAt(lanePositions(stage), Number.MAX_SAFE_INTEGER),
          appliedOn: stage === "applied" ? MOCK_TODAY : null,
          decidedAt: stage === "rejected" ? nowIso() : null,
          rejectionReason: null,
          fund: null,
          createdAt: nowIso(),
          archivedAt: null,
        };
        applyInput(r, input);
        db().push(r);
        events.set(r.id, []);
        log(r, "created", `Added to ${FUND_STAGE_LABEL[stage]}`);
        return publicCard(r);
      }),
    update: (id, input) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        checkInput(input);
        applyInput(r, input);
        log(r, "edited", "Changed the details");
        return publicCard(r);
      }),
    move: (id, input) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        if (r.stage === "approved") conflict("This call is approved and its fund is open. Close the fund in Finance instead.");
        if (!["found", "applying", "applied", "rejected"].includes(input.stage)) invalid("Pick Found, Applying, Applied or Rejected.", { stage: "invalid" });
        r.position = positionAt(lanePositions(input.stage, r.id), input.index ?? Number.MAX_SAFE_INTEGER);
        if (input.stage === "applied" && !r.appliedOn) r.appliedOn = MOCK_TODAY;
        if (input.stage === "rejected" && r.stage !== "rejected") {
          r.decidedAt = nowIso();
          r.rejectionReason = input.reason?.trim() || null;
        }
        if (input.stage !== "rejected") {
          r.decidedAt = null;
          r.rejectionReason = null;
        }
        log(r, "moved", `Moved from ${FUND_STAGE_LABEL[r.stage]} to ${FUND_STAGE_LABEL[input.stage]}${input.stage === "rejected" && r.rejectionReason ? `: ${r.rejectionReason}` : ""}`);
        r.stage = input.stage;
        return publicCard(r);
      }),
    approve: async (id, input) => {
      const r = await mockRead(() => {
        requireLevel("superadmin", APPROVE_ONLY);
        const found = row(id);
        if (found.stage === "approved") conflict("This call is already approved.");
        return found;
      });
      const fund = await finance.createFund({
        name: input.name?.trim() || r.title,
        type: fundTypeOfOpportunity(r.type),
        source: r.funder,
        entityId: r.entityId,
        totalPoisha: input.totalPoisha,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
        code: input.code ?? null,
        projectId: r.project?.id ?? null,
      });
      return mockWrite(() => {
        const live = row(id);
        live.stage = "approved";
        live.position = positionAt(lanePositions("approved", live.id), 0);
        live.decidedAt = nowIso();
        live.appliedOn ??= MOCK_TODAY;
        live.rejectionReason = null;
        live.fund = { id: fund.id, name: fund.name, code: fund.code };
        log(live, "approved", "Approved, and the fund opened in Finance");
        return publicCard(live);
      });
    },
    archive: (id) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        r.archivedAt = nowIso();
        log(r, "archived", "Archived");
      }),
    restore: (id) =>
      mockWrite(() => {
        requireTracker();
        const r = db().find((x) => x.id === id) ?? notFound("That funding call");
        r.archivedAt = null;
        log(r, "restored", "Restored");
        return publicCard(r);
      }),
    detail: (id) =>
      mockRead(() => {
        requireTracker();
        return detailOf(row(id));
      }),
    addFile: (id, input) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        if (!input.file.name.trim()) invalid("Attach a file.", { file: "required" });
        const { file: blob, ...meta } = input.file;
        const list = attachments.get(r.id) ?? [];
        list.unshift({
          id: newId("fof"),
          kind: input.kind,
          name: meta.name,
          sizeBytes: meta.sizeBytes,
          contentType: meta.contentType || "application/octet-stream",
          fileId: blob ? rememberBlob(blob) : (meta.fileId ?? newId("fil")),
          addedBy: personRef(viewer().id),
          addedAt: nowIso(),
          removed: false,
        });
        attachments.set(r.id, list);
        log(r, "file_added", `Added ${FILE_KIND_LABEL[input.kind]}: ${meta.name}`);
        return detailOf(r);
      }),
    removeFile: (id, fileId) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        const f = (attachments.get(r.id) ?? []).find((x) => x.id === fileId) ?? notFound("That file");
        if (!f.removed) {
          f.removed = true;
          log(r, "file_removed", `Removed ${FILE_KIND_LABEL[f.kind]}: ${f.name}`);
        }
        return detailOf(r);
      }),
    restoreFile: (id, fileId) =>
      mockWrite(() => {
        requireTracker();
        const r = row(id);
        const f = (attachments.get(r.id) ?? []).find((x) => x.id === fileId) ?? notFound("That file");
        if (f.removed) {
          f.removed = false;
          log(r, "file_added", `Added ${FILE_KIND_LABEL[f.kind]}: ${f.name}`);
        }
        return detailOf(r);
      }),
    access: () =>
      mockRead(() => {
        requireLevel("superadmin", MANAGE_ONLY);
        return accessView();
      }),
    setAccess: (userIds) =>
      mockWrite(() => {
        requireLevel("superadmin", MANAGE_ONLY);
        const wanted = [...new Set(userIds)];
        for (const id of wanted) {
          const p = people.find((x) => x.id === id && x.status === "active") ?? notFound("That person");
          if (p.level === "superadmin") invalid(`${p.name} is a Superadmin and always has the Fund tracker.`, { userIds: id });
        }
        granted = new Set(wanted);
        return accessView();
      }),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpFundTrackerApi(http: Http): FundTrackerApi {
  return {
    list: (query = {}) => http.get(`/v1/fund-opportunities${qs({ entity: query.entity, archived: query.archived ? "true" : undefined })}`),
    create: (input) => http.post("/v1/fund-opportunities", input),
    update: (id, input) => http.patch(`/v1/fund-opportunities/${enc(id)}`, input),
    move: (id, input) => http.post(`/v1/fund-opportunities/${enc(id)}/move`, input),
    approve: (id, input) => http.post(`/v1/fund-opportunities/${enc(id)}/approve`, input),
    archive: (id) => http.delete(`/v1/fund-opportunities/${enc(id)}`),
    restore: (id) => http.post(`/v1/fund-opportunities/${enc(id)}/restore`),
    detail: (id) => http.get(`/v1/fund-opportunities/${enc(id)}`),
    access: () => http.get("/v1/fund-tracker/access"),
    setAccess: (userIds) => http.put("/v1/fund-tracker/access", { userIds }),
    addFile: async (id, input) => {
      // The bytes go to storage first through a signed link; the API then attaches the stored file.
      const { file: blob, ...meta } = input.file;
      const fileId = blob ? await uploadFile(http, blob, { name: meta.name, ownerModule: "fund_call" }) : meta.fileId;
      return http.post(`/v1/fund-opportunities/${enc(id)}/files`, { kind: input.kind, file: { ...meta, ...(fileId ? { fileId } : {}) } });
    },
    removeFile: (id, fileId) => http.delete(`/v1/fund-opportunities/${enc(id)}/files/${enc(fileId)}`),
    restoreFile: (id, fileId) => http.post(`/v1/fund-opportunities/${enc(id)}/files/${enc(fileId)}/restore`),
  };
}

/** Home's approvals inbox mock: calls still being prepared that close from `today` up to `withinDays` later, soonest first. No permission check. */
export function mockClosingCalls(today: string, withinDays: number, ownerId?: string): { id: string; title: string; funder: string; closesOn: string }[] {
  const last = addDayKeys(today, withinDays);
  return db()
    .filter((r) => !r.archivedAt && (r.stage === "found" || r.stage === "applying") && r.closesOn !== null && r.closesOn >= today && r.closesOn <= last && (!ownerId || r.owner?.id === ownerId))
    .sort((a, b) => (a.closesOn ?? "").localeCompare(b.closesOn ?? "") || a.title.localeCompare(b.title))
    .map((r) => ({ id: r.id, title: r.title, funder: r.funder, closesOn: r.closesOn ?? "" }));
}

/** The project hub mock's read of the tracker: approved funding calls that are not archived. No permission check. */
export function mockApprovedCalls(): { id: string; title: string; projectId: string | null; fundId: string | null }[] {
  return db()
    .filter((r) => r.stage === "approved" && !r.archivedAt)
    .map((r) => ({ id: r.id, title: r.title, projectId: r.project?.id ?? null, fundId: r.fund?.id ?? null }));
}
