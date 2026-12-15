/*
 * Seed data for the Projects mock: one board per project with 4 or 5 lanes
 * and 6 to 18 cards, relative to FIXTURE_NOW (Wed 18 Nov 2026, Dhaka).
 * Ids, names, entities, leads and members follow `projectSeeds` in fixtures.
 * Invented content only.
 */

export interface LaneSeed {
  name: string;
  wipLimit?: number;
  done?: boolean;
}

export interface LabelSeed {
  key: string;
  name: string;
  /** Label colours come from the API, like role colours. */
  color: string;
}

/** [author id, hours ago, text] */
export type CommentSeed = [string, number, string];
/** [file name, size in KB, MIME type, uploader id, hours ago] */
export type FileSeed = [string, number, string, string, number];

export interface CardSeed {
  n: number;
  title: string;
  /** Index into the project's lanes. */
  lane: number;
  labels?: string[];
  /** Defaults to medium. */
  pri?: "low" | "medium" | "high";
  who?: string[];
  /** Due date, in days from FIXTURE_NOW. */
  due?: number;
  start?: number;
  desc?: string;
  check?: Array<[string, boolean]>;
  comments?: CommentSeed[];
  files?: FileSeed[];
  /** Hours ago the card was created. */
  created?: number;
  by?: string;
  watch?: string[];
}

export interface ProjectExtraSeed {
  key: string;
  description: string;
  overseerId: string;
  /** People added to the project on top of `projectSeeds` members (the Overseer when not already a member). */
  extraMemberIds?: string[];
  createdHoursAgo: number;
  recentMessageCount: number;
  lastMessageHoursAgo: number | null;
  lanes: LaneSeed[];
  labels: LabelSeed[];
  cards: CardSeed[];
}

const FIVE_LANES: LaneSeed[] = [
  { name: "Backlog" },
  { name: "To do" },
  { name: "In progress", wipLimit: 4 },
  { name: "Review", wipLimit: 3 },
  { name: "Done", done: true },
];

const PDF = "application/pdf";
const PNG = "image/png";
const CSV = "text/csv";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const PROJECT_EXTRAS: Record<string, ProjectExtraSeed> = {
  prj_scriptor: {
    key: "SCR",
    description: "Document authoring for offices: write letters and reports in Bangla and English, then export to PDF and Word.",
    overseerId: "usr_rafi",
    createdHoursAgo: 24 * 120,
    recentMessageCount: 38,
    lastMessageHoursAgo: 0.4,
    lanes: FIVE_LANES,
    labels: [
      { key: "editor", name: "Editor", color: "#2563eb" },
      { key: "export", name: "Export", color: "#7c3aed" },
      { key: "bug", name: "Bug", color: "#dc2626" },
      { key: "design", name: "Design", color: "#ea580c" },
      { key: "docs", name: "Docs", color: "#16a34a" },
      { key: "accounts", name: "Accounts", color: "#0891b2" },
    ],
    cards: [
      { n: 23, title: "Spell check for Bangla documents", lane: 0, labels: ["editor"], created: 24 * 40 },
      { n: 27, title: "Templates gallery for letters and reports", lane: 0, labels: ["design"], who: ["usr_karim"], created: 24 * 30 },
      { n: 31, title: "Version history panel", lane: 0, labels: ["editor"], created: 24 * 25 },
      { n: 44, title: "Keyboard shortcuts cheat sheet", lane: 0, labels: ["docs"], created: 24 * 3 },
      {
        n: 35,
        title: "Onboarding emails",
        lane: 1,
        labels: ["docs", "accounts"],
        who: ["usr_imran", "usr_misbah"],
        due: -3,
        desc: "Three emails for new workspaces: welcome, first document, invite your team.\nCopy is in the shared doc. Send through Brevo with our templates.",
        check: [
          ["Write the welcome email", true],
          ["Write the first document email", false],
          ["Add the Brevo templates", false],
        ],
        created: 24 * 14,
      },
      { n: 33, title: "Share a document by link with view-only access", lane: 1, labels: ["accounts"], who: ["usr_misbah"], due: 6, created: 24 * 12 },
      { n: 36, title: "Table of contents block", lane: 1, labels: ["editor"], who: ["usr_farhan"], due: 9, created: 24 * 10 },
      { n: 43, title: "Export to DOCX with styles", lane: 1, labels: ["export"], who: ["usr_misbah"], due: 12, created: 24 * 4 },
      { n: 45, title: "Comment threads on selected text", lane: 1, labels: ["editor"], who: ["usr_imran"], due: 8, created: 24 * 2 },
      {
        n: 42,
        title: "Export to PDF",
        lane: 2,
        labels: ["export"],
        who: ["usr_misbah", "usr_farhan"],
        due: 1,
        start: -6,
        desc: "Render the document in the browser and save it as PDF (decision 0005).\nKeep page size, margins and the letterhead. Bangla text must embed Noto Sans Bengali.",
        check: [
          ["A4 and Letter page sizes", true],
          ["Margins from document settings", true],
          ["Embed Bangla font", true],
          ["Letterhead on the first page only", false],
          ["Page numbers in the footer", false],
          ["Test with a 40 page report", false],
        ],
        comments: [
          ["usr_farhan", 30, "Use the same renderer as the Document Hub so letters look identical."],
          ["usr_misbah", 6, "Bangla conjuncts render correctly now. @Farhan can you check the letterhead spacing?"],
          ["usr_farhan", 0.6, "Looks good on A4. Assigned you the footer part too."],
        ],
        files: [
          ["pdf-export-spec.pdf", 420, PDF, "usr_farhan", 140],
          ["letterhead-a4.png", 860, PNG, "usr_karim", 52],
        ],
        created: 24 * 9,
        by: "usr_farhan",
        watch: ["usr_farhan", "usr_misbah"],
      },
      {
        n: 39,
        title: "Track changes and suggestions",
        lane: 2,
        labels: ["editor"],
        who: ["usr_farhan", "usr_misbah"],
        due: 5,
        start: -3,
        check: [
          ["Insertions and deletions", true],
          ["Accept and reject", true],
          ["Show who changed what", false],
          ["Filter by person", false],
          ["Keyboard shortcuts", false],
        ],
        created: 24 * 8,
      },
      {
        n: 40,
        title: "Paste from Word keeps headings and lists",
        lane: 2,
        labels: ["editor", "bug"],
        who: ["usr_misbah"],
        due: -2,
        desc: "Pasting from Word drops heading levels and turns numbered lists into plain paragraphs.",
        comments: [["usr_rafi", 26, "Two customers reported this last week. Can we get it into this sprint?"]],
        files: [["sample-from-word.docx", 64, DOCX, "usr_rafi", 26]],
        created: 24 * 6,
        by: "usr_rafi",
      },
      {
        n: 38,
        title: "Login rate limit",
        lane: 3,
        labels: ["bug", "accounts"],
        who: ["usr_imran", "usr_misbah"],
        due: 0,
        desc: "Limit sign-in attempts per account and per IP. Show how long to wait.",
        comments: [
          ["usr_misbah", 20, "The wait time should count down in the message."],
          ["usr_imran", 3, "Pushed a fix, ready for review."],
        ],
        created: 24 * 7,
      },
      { n: 41, title: "Dark mode for the editor canvas", lane: 3, labels: ["design"], who: ["usr_karim"], due: 2, files: [["dark-canvas-mockup.png", 1240, PNG, "usr_karim", 30]], created: 24 * 11 },
      { n: 30, title: "Autosave every 10 seconds", lane: 4, labels: ["editor"], who: ["usr_farhan"], due: -9, created: 24 * 34 },
      { n: 32, title: "Sign in with 2FA", lane: 4, labels: ["accounts"], who: ["usr_imran"], due: -6, created: 24 * 28 },
      { n: 34, title: "Page size and margins", lane: 4, labels: ["export"], who: ["usr_misbah"], due: -4, created: 24 * 20 },
      { n: 37, title: "Fix cursor jump after undo", lane: 4, labels: ["bug"], who: ["usr_misbah"], created: 24 * 9 },
    ],
  },
  prj_ledger: {
    key: "LGR",
    description: "Accounting app for small businesses on Android and iPhone: vouchers, ledgers and reports in taka.",
    overseerId: "usr_tanvir",
    extraMemberIds: ["usr_tanvir"],
    createdHoursAgo: 24 * 80,
    recentMessageCount: 14,
    lastMessageHoursAgo: 5,
    lanes: FIVE_LANES,
    labels: [
      { key: "android", name: "Android", color: "#16a34a" },
      { key: "ios", name: "iOS", color: "#2563eb" },
      { key: "sync", name: "Sync", color: "#7c3aed" },
      { key: "bug", name: "Bug", color: "#dc2626" },
      { key: "design", name: "Design", color: "#ea580c" },
    ],
    cards: [
      { n: 8, title: "Offline mode for entering vouchers", lane: 0, labels: ["sync"], created: 24 * 50 },
      { n: 11, title: "VAT summary report", lane: 0, created: 24 * 33 },
      { n: 12, title: "Scan receipts with the camera", lane: 1, labels: ["android", "ios"], pri: "high", who: ["usr_misbah"], due: 10, created: 24 * 18 },
      { n: 18, title: "Trial balance export to Excel", lane: 1, who: ["usr_rafi"], due: 14, files: [["trial-balance-sample.xlsx", 38, XLSX, "usr_rafi", 70]], created: 24 * 4 },
      {
        n: 14,
        title: "Bank reconciliation screen",
        lane: 2,
        labels: ["design"],
        who: ["usr_karim"],
        due: -1,
        files: [["reconciliation-flow.png", 940, PNG, "usr_karim", 44]],
        comments: [["usr_rafi", 40, "Match by amount and date first, then by reference."]],
        created: 24 * 15,
      },
      {
        n: 15,
        title: "Sync conflicts when two people edit a voucher",
        lane: 2,
        labels: ["sync", "bug"],
        who: ["usr_misbah"],
        due: 2,
        desc: "Last write wins today, so edits can vanish. Keep both versions and ask which one to keep.",
        check: [
          ["Detect the conflict on sync", true],
          ["Show both versions", false],
          ["Keep the chosen one and log the other", false],
        ],
        created: 24 * 10,
      },
      { n: 16, title: "Taka amounts with lakh grouping", lane: 3, who: ["usr_misbah"], due: 0, created: 24 * 8 },
      { n: 17, title: "App icon and splash screen", lane: 3, labels: ["design"], pri: "low", who: ["usr_karim"], due: 3, created: 24 * 9 },
      { n: 9, title: "Chart of accounts import", lane: 4, who: ["usr_misbah"], due: -12, created: 24 * 40 },
      { n: 10, title: "PIN lock on app open", lane: 4, labels: ["android", "ios"], pri: "high", who: ["usr_misbah"], due: -8, created: 24 * 36 },
      { n: 13, title: "Crash on Android 11 when opening a ledger", lane: 4, labels: ["android", "bug"], who: ["usr_rafi"], created: 24 * 20 },
    ],
  },
  prj_monsoon: {
    key: "MON",
    description: "Low-cost rain, humidity and soil moisture sensors for flood warning in Sylhet, with a LoRa network and an open dataset.",
    overseerId: "usr_rafi",
    createdHoursAgo: 24 * 150,
    recentMessageCount: 22,
    lastMessageHoursAgo: 1.5,
    lanes: [{ name: "Backlog" }, { name: "To do" }, { name: "In progress", wipLimit: 3 }, { name: "Done", done: true }],
    labels: [
      { key: "hardware", name: "Hardware", color: "#ea580c" },
      { key: "field", name: "Field work", color: "#16a34a" },
      { key: "data", name: "Data", color: "#2563eb" },
      { key: "paper", name: "Paper", color: "#7c3aed" },
    ],
    cards: [
      { n: 4, title: "Solar panel sizing for rooftop nodes", lane: 0, labels: ["hardware"], created: 24 * 60 },
      { n: 11, title: "Enclosure redesign for waterproofing", lane: 0, labels: ["hardware"], created: 24 * 9 },
      {
        n: 7,
        title: "Install nodes at the Sylhet test site",
        lane: 1,
        labels: ["field"],
        who: ["usr_nadia", "usr_ayesha"],
        due: 6,
        desc: "Five nodes on rooftops near the Surma. Bring spare batteries and the LoRa gateway.",
        check: [
          ["Confirm rooftop access with owners", true],
          ["Book the microbus", false],
          ["Pack spare batteries and probes", false],
          ["Test the gateway before leaving", false],
        ],
        created: 24 * 12,
      },
      { n: 9, title: "Clean the July humidity dataset", lane: 1, labels: ["data"], who: ["usr_nadia"], due: -1, files: [["humidity-july-raw.csv", 5600, CSV, "usr_nadia", 120]], created: 24 * 16 },
      { n: 10, title: "Draft methods section for the IEEE paper", lane: 1, labels: ["paper"], who: ["usr_ayesha"], due: 13, created: 24 * 6 },
      { n: 13, title: "Order spare soil moisture probes", lane: 1, labels: ["hardware"], who: ["usr_rafi"], due: 3, created: 24 * 2 },
      {
        n: 6,
        title: "Calibrate rain gauges against BMD station data",
        lane: 2,
        labels: ["data", "field"],
        who: ["usr_nadia", "usr_ayesha"],
        due: 1,
        start: -5,
        check: [
          ["Get the BMD hourly data for October", true],
          ["Line up timestamps in Dhaka time", true],
          ["Fit the correction per gauge", false],
          ["Write up the method", false],
        ],
        comments: [
          ["usr_ayesha", 28, "Gauge 3 reads about 8% low. Check the funnel for debris before correcting it."],
          ["usr_nadia", 4, "Cleaned it. New readings are within 2%. @Ayesha I will fit the rest today."],
        ],
        files: [["bmd-october-hourly.csv", 2200, CSV, "usr_nadia", 50]],
        created: 24 * 10,
        by: "usr_ayesha",
        watch: ["usr_ayesha"],
      },
      {
        n: 8,
        title: "LoRa range test in heavy rain",
        lane: 2,
        labels: ["hardware", "field"],
        who: ["usr_tahmina"],
        due: -4,
        comments: [["usr_tahmina", 30, "Waiting for a rainy day. The forecast says Friday."]],
        created: 24 * 20,
      },
      { n: 12, title: "Battery life log, week 46", lane: 2, labels: ["data"], who: ["usr_nadia"], due: 0, created: 24 * 5 },
      { n: 2, title: "Pick the microcontroller board", lane: 3, labels: ["hardware"], who: ["usr_tahmina"], due: -40, created: 24 * 130 },
      { n: 3, title: "Land-use permission from the union parishad", lane: 3, labels: ["field"], who: ["usr_ayesha"], due: -30, files: [["permission-letter.pdf", 310, PDF, "usr_ayesha", 24 * 32]], created: 24 * 110 },
      { n: 5, title: "Dashboard for live readings", lane: 3, labels: ["data"], who: ["usr_nadia"], due: -14, created: 24 * 70 },
    ],
  },
  prj_bangla_nlp: {
    key: "BNC",
    description: "An open, annotated corpus of modern Bangla news and social text for named entities, with baseline models.",
    overseerId: "usr_ayesha",
    createdHoursAgo: 24 * 200,
    recentMessageCount: 9,
    lastMessageHoursAgo: 20,
    lanes: FIVE_LANES,
    labels: [
      { key: "annotation", name: "Annotation", color: "#ea580c" },
      { key: "data", name: "Data", color: "#2563eb" },
      { key: "model", name: "Model", color: "#7c3aed" },
      { key: "paper", name: "Paper", color: "#16a34a" },
    ],
    cards: [
      { n: 14, title: "Collect 2,000 news articles from 2025", lane: 0, labels: ["data"], created: 24 * 20 },
      { n: 20, title: "Baseline NER model on batches 01 to 06", lane: 0, labels: ["model"], created: 24 * 7 },
      { n: 18, title: "Tokenizer handles conjunct letters", lane: 1, labels: ["model"], who: ["usr_tahmina"], due: 7, created: 24 * 9 },
      { n: 19, title: "Dataset card and licence", lane: 1, labels: ["paper"], who: ["usr_ayesha"], due: 11, created: 24 * 8 },
      { n: 21, title: "Check dialect words with the linguist", lane: 1, labels: ["annotation"], who: ["usr_nadia"], due: 4, created: 24 * 3 },
      {
        n: 16,
        title: "Annotate batch 07 (1,200 sentences)",
        lane: 2,
        labels: ["annotation"],
        who: ["usr_nadia"],
        due: -2,
        start: -9,
        check: [
          ["Sentences 1 to 400", true],
          ["Sentences 401 to 800", true],
          ["Sentences 801 to 1,200", false],
          ["Second pass on person names", false],
        ],
        comments: [["usr_tahmina", 22, "Mark place names inside organisation names as part of the organisation."]],
        files: [["labels-batch-07.csv", 2150, CSV, "usr_nadia", 18]],
        created: 24 * 14,
      },
      { n: 17, title: "Inter-annotator agreement for batch 06", lane: 2, labels: ["annotation"], who: ["usr_ayesha", "usr_nadia"], due: 1, created: 24 * 6 },
      {
        n: 15,
        title: "Annotation guidelines v2 for named entities",
        lane: 3,
        labels: ["annotation"],
        who: ["usr_tahmina"],
        due: 2,
        files: [["ner-guidelines-v2.pdf", 780, PDF, "usr_tahmina", 26]],
        created: 24 * 16,
      },
      { n: 12, title: "Remove duplicate sentences", lane: 4, labels: ["data"], who: ["usr_nadia"], due: -20, created: 24 * 60 },
      { n: 13, title: "Set up the annotation tool", lane: 4, labels: ["annotation"], who: ["usr_tahmina"], due: -35, created: 24 * 90 },
    ],
  },
  prj_website: {
    key: "WEB",
    description: "New company website with case studies, a Lab research page and careers.",
    overseerId: "usr_farhan",
    extraMemberIds: ["usr_farhan"],
    createdHoursAgo: 24 * 260,
    recentMessageCount: 0,
    lastMessageHoursAgo: 24 * 50,
    lanes: FIVE_LANES,
    labels: [
      { key: "design", name: "Design", color: "#ea580c" },
      { key: "content", name: "Content", color: "#16a34a" },
    ],
    cards: [
      { n: 6, title: "Bangla version of the site", lane: 0, labels: ["content"], created: 24 * 200 },
      { n: 5, title: "Careers page", lane: 3, labels: ["content"], who: ["usr_karim"], due: -60, created: 24 * 210 },
      { n: 1, title: "New home page hero", lane: 4, labels: ["design"], who: ["usr_karim"], due: -90, created: 24 * 250 },
      { n: 2, title: "Case studies page", lane: 4, labels: ["content"], who: ["usr_imran"], due: -80, created: 24 * 245 },
      { n: 3, title: "Contact form spam filter", lane: 4, who: ["usr_imran"], due: -75, created: 24 * 240 },
      { n: 4, title: "Lab research page", lane: 4, labels: ["content", "design"], who: ["usr_karim"], due: -70, created: 24 * 235 },
    ],
  },
};

/** Lanes and labels for a new project's first board. */
export const NEW_PROJECT_LANES: LaneSeed[] = [
  { name: "To do" },
  { name: "In progress" },
  { name: "Review" },
  { name: "Done", done: true },
];

export const NEW_PROJECT_LABELS: LabelSeed[] = [
  { key: "feature", name: "Feature", color: "#2563eb" },
  { key: "bug", name: "Bug", color: "#dc2626" },
  { key: "design", name: "Design", color: "#ea580c" },
  { key: "research", name: "Research", color: "#7c3aed" },
  { key: "docs", name: "Docs", color: "#16a34a" },
];
