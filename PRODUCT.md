# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Staff of two companies, Big-Matrix Solutions ("Solutions") and Big-Matrix R&D Lab ("Lab"), a few dozen people in Dhaka: researchers, research assistants, software developers, designers, project managers, an office manager, and the leadership (CEO, COO, CTO, CHRO).

Situation (confirmed): mostly on a laptop or monitor at work, with Big Brain open for hours as the day's working tool. Phones are for quick checks: chat, approvals, the Log Book, notifications.

Three permission levels shape what each person sees: Member, Admin, Superadmin (`docs/01-product/feature-plan.md`).

## Product Purpose

One invite-only internal platform that works as the companies' shared memory: people and roles, projects with boards and cards, chat, meetings, the weekly Log Book, finance (funds, expenses, salaries), official documents, dashboards and notifications. Success means the team runs its week in Big Brain instead of scattered tools, and nothing important is lost.

## Positioning

Built for exactly these two companies and their rules: a Sunday to Thursday Log Book week due Thursday night Dhaka time, money in taka with lakh grouping, entity tags for Solutions and Lab, official documents on each entity's letterhead with QR verification, and permission levels separate from role titles. A generic workspace tool cannot claim these.

## Operating Context

- All business rules run in Asia/Dhaka time; money is BDT only, stored in poisha.
- Weekly rhythm: Log Book entries Sunday to Thursday, a Friday 10:00 reminder, late weeks still fillable.
- Finance: Superadmins approve expense requests and close months; everyone else sees only their own requests and salary.
- Documents are issued as PDFs rendered in the browser and verified publicly by QR code.
- Hosted on Cloudflare's free plan; the web app is a static export (`docs/17-decisions`).

## Capabilities and Constraints

- Two themes share one codebase and the same `bb-` component class names (decisions 0008, 0010). **Standard** is the default for everyone; **FUI** is optional and owned separately. Standard can be redesigned freely; FUI must not change.
- Standard offers light, dark and "follow the device", plus per-person accent colour choices (Settings > Appearance).
- Bengali text must render (Noto Sans Bengali in the font stacks).
- No em dashes in UI copy; sentence case; the copy rules in `.claude/rules/design.md`.
- Icons are Lucide only (decision 0009).

## Brand Commitments

- Big Brain is its own internal product identity, not the Big-Matrix company brand (confirmed). The Big-Matrix brand stays on documents and letterheads.
- Keep the current logo (confirmed). Everything else in the visual identity is open for the Standard redesign.
- The owner's stated ambition for Standard: very aesthetic, modern and current, clearly authored, never generic or "AI-made" looking. References to be gathered from Pinterest by the design work, not fixed here.

## Evidence on Hand

- Product and rules: `docs/01-product/feature-plan.md`, `SRS.md`, `docs/04-design/README.md`.
- Demo data with invented people (`CREDENTIALS.md`); there are no real customer quotes, metrics or testimonials, and none may be invented.
- Logo and app icons: `apps/web/public/icons` (temporary "BB" monogram, kept as the logo for now).

## Product Principles

1. Calm for all-day use: the interface should be easy to live in for hours, with attention reserved for what needs action.
2. One signal per problem: a late week or overdue card is said once, clearly, with the way to fix it.
3. Local truth first: Dhaka time, taka, lakh grouping, Sunday to Thursday weeks, both entities.
4. Nothing is lost: drafts, history, undo and audit trails are part of the experience, not hidden features.
5. Least access, plainly shown: people see only what their level allows, and the interface never pretends otherwise.

## Accessibility & Inclusion

WCAG 2.2 AA (`docs/04-design/README.md`): 4.5:1 text contrast, visible focus on every control, targets at least 24px (44px on touch), keyboard and menu alternatives for drag and hover, status never by colour alone, reduced motion respected.
