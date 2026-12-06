import { schema } from "@big-brain/db";
import { seedRows, type ModuleSeed, type SeedContext } from "../types";
import { clock } from "./clock";
import { liveCards } from "./projects";

type Row = typeof schema.notifications.$inferInsert;
type Kind = Row["kind"];

interface Spec {
  userId: string;
  kind: Kind;
  title: string;
  body?: string;
  link: string | null;
  actorId?: string;
  /** Hours ago. */
  ago: number;
  read?: boolean;
}

/** Fresh notification-centre items for the people most likely to be used for review, dated from now. */
export const notifications: ModuleSeed = async (ctx: SeedContext) => {
  const { ago } = clock(ctx);
  const card = (title: string) => liveCards().find((c) => c.title === title)!;
  const boardLink = (title: string) => {
    const c = card(title);
    return `/projects/board/?id=${c.project}&card=${c.ref}`;
  };

  const specs: Spec[] = [
    { userId: "usr_tanvir", kind: "expense_submitted", title: "Ayesha Rahman sent an expense request for ৳4,200.00", body: "Station 4 battery pack, deposit", link: "/finance/requests/", actorId: "usr_ayesha", ago: 1.5 },
    { userId: "usr_tanvir", kind: "leave_requested", title: "Imran Hossain asked for leave on 2 days", link: "/leave/?tab=requests&request=lvr_live_imran_casual", actorId: "usr_imran", ago: 3 },
    { userId: "usr_tanvir", kind: "mention", title: "Nadia Karim mentioned you in #lab-general", body: "@Tanvir can we confirm the Sylhet transport dates today?", link: "/chat/", actorId: "usr_nadia", ago: 5 },
    { userId: "usr_tanvir", kind: "card_assigned", title: `Rafiul Islam assigned you ${card("Sign off the budget screen").ref} Sign off the budget screen`, link: boardLink("Sign off the budget screen"), actorId: "usr_rafi", ago: 8 },
    { userId: "usr_tanvir", kind: "comment", title: `Farhan Mahmud commented on ${card("Approve release notes for v0.9").ref}`, body: "Draft is ready for your read.", link: boardLink("Approve release notes for v0.9"), actorId: "usr_farhan", ago: 20 },
    { userId: "usr_tanvir", kind: "card_due", title: `${card("Approve release notes for v0.9").ref} Approve release notes for v0.9 is due tomorrow`, link: boardLink("Approve release notes for v0.9"), ago: 24 },
    { userId: "usr_tanvir", kind: "meeting_soon", title: "Product sync starts in 90 minutes", link: "/meetings/view/?id=mtg_live_product_sync", ago: 0.4 },
    { userId: "usr_tanvir", kind: "document_expiring", title: "Two documents expire in the next 30 days", link: "/documents/?view=expiring", ago: 30 },
    { userId: "usr_tanvir", kind: "fund_deadline", title: "Funding call closes in 12 days", body: "Check the Fund tracker for the open calls.", link: "/fund-tracker/", ago: 52, read: true },
    { userId: "usr_tanvir", kind: "expense_approved", title: "You approved Sadia's request for ৳18,900.00", link: "/finance/requests/", ago: 70, read: true },
    { userId: "usr_tanvir", kind: "leave_decided", title: "Your annual leave request was approved by Dr Monir Uddin", link: "/leave/", actorId: "usr_monir", ago: 24 * 4, read: true },

    { userId: "usr_rafi", kind: "leave_decided", title: "Your casual leave request was declined", body: "Sprint review for Ledger Mobile is that day.", link: "/leave/", actorId: "usr_tanvir", ago: 6 },
    { userId: "usr_rafi", kind: "meeting_invite", title: "Dr Monir Uddin invited you to Year-end planning", link: "/meetings/view/?id=mtg_live_planning", actorId: "usr_monir", ago: 15 },
    { userId: "usr_farhan", kind: "card_assigned", title: `Tanvir Hasan assigned you ${card("Table of contents block: nested headings").ref}`, link: boardLink("Table of contents block: nested headings"), actorId: "usr_tanvir", ago: 10 },
    { userId: "usr_farhan", kind: "comment", title: `Misbah Khan commented on ${card("Approve release notes for v0.9").ref}`, body: "Table page breaks are fixed in v0.9.", link: boardLink("Approve release notes for v0.9"), actorId: "usr_misbah", ago: 6 },
    { userId: "usr_ayesha", kind: "leave_decided", title: "Your sick leave request was approved by Tanvir Hasan", link: "/leave/", actorId: "usr_tanvir", ago: 2 },
    { userId: "usr_ayesha", kind: "mention", title: "Tahmina Akter mentioned you in #monsoon", body: "@Ayesha the station 4 quote is attached to the card.", link: "/chat/", actorId: "usr_tahmina", ago: 9 },
  ];

  const rows: Row[] = specs.map((s, i) => {
    const at = ago(s.ago);
    return {
      id: `ntf_live_${s.userId.slice(4)}_${String(i + 1).padStart(2, "0")}`,
      userId: s.userId,
      kind: s.kind,
      payload: { title: s.title, ...(s.body ? { body: s.body } : {}), link: s.link, ...(s.actorId ? { actorId: s.actorId } : {}) },
      readAt: s.read ? at + 600_000 : null,
      createdAt: at,
    };
  });
  return [seedRows(schema.notifications, rows)];
};
