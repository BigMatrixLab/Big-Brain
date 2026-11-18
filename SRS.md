# Big Brain: Software Requirements Specification

| | |
| --- | --- |
| Version | 1.0 (draft) |
| Date | Wed 18 Nov 2026 |
| Prepared by | Misbah Khan |
| Status | Frontend built on a mock API; backend not started |

## Contents

1. Introduction
2. Overall description
3. Functional requirements
4. External interface requirements
5. Non-functional requirements
6. Data requirements
7. Constraints and assumptions
8. Acceptance criteria
9. Out of scope
10. Open items
11. Traceability

---

## 1. Introduction

### 1.1 Purpose

This document states what Big Brain must do and the limits it must work within. It is written for the people who build, test and approve the system: developers, the QA owner and the Superadmins of both entities.

### 1.2 Scope

Big Brain is one invite-only web platform for **Big-Matrix Solutions** ("Solutions") and **Big-Matrix R&D Lab** ("Lab"). It holds accounts, roles, projects, meetings, chat, the weekly Log Book, finance, official documents, dashboards and notifications in one place, so it works as the company's shared memory.

It runs entirely on Cloudflare's free plan.

### 1.3 Sources

This SRS consolidates the documents below. Where they disagree, the order of precedence is: accepted decision records, then the feature plan, then the technical docs.

| Source | Path |
| --- | --- |
| Feature plan (product source of truth) | `docs/01-product/feature-plan.md` |
| Decision records 0001 to 0010 | `docs/17-decisions/` |
| Architecture | `docs/05-architecture/README.md` |
| API contract | `docs/07-api/README.md` |
| Data model | `docs/08-database/README.md` |
| Security | `docs/09-security/README.md` |
| Design and UX rules | `docs/04-design/README.md`, `.claude/rules/design.md` |
| Testing | `docs/10-testing/README.md` |
| Build status | `HANDOFF.md` |

### 1.4 Definitions

| Term | Meaning |
| --- | --- |
| Entity | Solutions or Lab. Projects, funds and documents carry an entity tag (Solutions, Lab or both). |
| Role | A person's designation and badge colour, for example Researcher. One per person. |
| Permission level | What a person may do: Member, Admin or Superadmin. Separate from role. |
| Lead, Overseer | Project roles with equal powers inside a project. One Overseer, one or more Leads. |
| Log week | Sunday to Thursday, Asia/Dhaka. Due by Thursday 23:59:59 Dhaka. |
| Late | A Log Book entry submitted after its week's deadline. |
| Fund | Any source of money: grant, investment, client payment or internal money. |
| Budget head | An approved spending line inside a fund, with an allocated amount. |
| Poisha | 1/100 of a taka. All money is stored as whole poisha. |
| Soft delete | Marking a row deleted (`deleted_at`, `deleted_by`) instead of removing it. |
| Audited | The action writes a row to the append-only audit log in the same transaction. |
| Dhaka time | Asia/Dhaka (UTC+6, no daylight saving). |

### 1.5 Requirement conventions

- Each requirement has an ID (`FR-AUTH-03`, `NFR-SEC-02`).
- **Must** = required for launch. **Should** = a recommendation from the feature plan that is planned but may follow launch.
- "The system" means Big Brain as a whole: web app, API and scheduled jobs.

---

## 2. Overall description

### 2.1 Product perspective

Big Brain replaces scattered tools (chat apps, spreadsheets, Trello boards, Word templates) with one system. It is a new, self-contained product with three deployables:

| Deployable | What it is |
| --- | --- |
| `apps/web` | Next.js static export, installable PWA. Talks only to the API. |
| `apps/api` | Cloudflare Worker (Hono). JSON API, WebSockets, serves the web build. Hosts the chat and dispatcher Durable Objects. |
| `apps/worker` | Cloudflare Cron Worker for scheduled jobs. |

Storage: D1 (main database), Durable Objects (chat messages), R2 (files). External services: Brevo (email) and browser push services (Web Push).

### 2.2 User classes

| Class | Who | What they do |
| --- | --- | --- |
| Member | Researchers, Research Assistants, Software Developers | Work in their own projects, chat, write the Log Book, submit expense requests, see their own salary and documents |
| Admin | Members given Admin permission | Everything Members do, plus every project, every Log Book, the entity dashboard and the Document Hub |
| Superadmin | CEO, COO, CTO, CHRO | Full control: accounts, roles, Finance, audit log, audited chat exports |
| Invited person | Someone with an invite link | Finishes account setup only |
| Public visitor | Anyone holding an issued document | Opens the QR verification page only |

The expected user base is a few dozen people.

### 2.3 Operating environment

- Current desktop and mobile browsers (Chrome, Edge, Safari, Firefox). Installable as a PWA; on iPhone, browser push requires installing to the home screen.
- Hosted on Cloudflare Workers free plan, one domain for app and API.
- Business time zone Asia/Dhaka. Currency BDT only.

### 2.4 Design constraints

See section 7 for the full list. The defining ones: Cloudflare free plan limits (10 ms CPU per request, 50 D1 queries and 50 subrequests per invocation), a static-export frontend, PDFs generated in the browser, and nothing ever hard-deleted.

---

## 3. Functional requirements

### 3.1 Accounts and security (AUTH)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AUTH-01 | The system shall have no public sign-up. Only a Superadmin can create an account, by entering name, email, role, permission level and entities. | Must |
| FR-AUTH-02 | Creating an account shall email a one-time setup link. The link shall expire, stop working once used, and can be resent (the old link then stops working) or withdrawn. | Must |
| FR-AUTH-03 | The invited person shall set a password and profile from the link, and may set up 2FA. Admin and Superadmin invites shall require 2FA before setup completes. | Must |
| FR-AUTH-04 | People shall sign in with email and password. Passwords shall be at least 12 characters and checked against a list of common passwords. | Must |
| FR-AUTH-05 | 2FA shall support an authenticator app (recommended), an email code (fallback) and ten single-use recovery codes shown once at setup. A person may enable both methods. | Must |
| FR-AUTH-06 | 2FA shall be mandatory for Admins and Superadmins. Anyone promoted to those levels shall be blocked (`two_factor_required`) until they set it up. | Must |
| FR-AUTH-07 | For Members without 2FA, a dismissible reminder shall appear after every fresh email-and-password sign-in, but not when an existing session is restored. | Must |
| FR-AUTH-08 | A person shall be able to reset their own password through an emailed link. The answer shall be the same whether or not the email exists. A reset ends every session. | Must |
| FR-AUTH-09 | A Superadmin shall be able to issue a temporary password that is emailed directly to the person (the Superadmin never sees it), works once, expires after 24 hours and forces a new password before anything else. | Must |
| FR-AUTH-10 | A Superadmin shall be able to reset a person's 2FA. | Must |
| FR-AUTH-11 | Five wrong passwords in a row shall lock the account for 15 minutes. Sign-in shall also be rate limited per IP. | Must |
| FR-AUTH-12 | Each person shall see their active sessions (device, browser, last active) and be able to end one or all others. | Must |
| FR-AUTH-13 | A Superadmin shall be able to force-logout anyone and deactivate or reactivate any account. Deactivation ends all sessions immediately. Accounts are never deleted; their content stays, marked as from a deactivated user. | Must |
| FR-AUTH-14 | The last active Superadmin shall not be demoted or deactivated. | Must |
| FR-AUTH-15 | The system shall email a person when their account signs in from a new device. | Should |
| FR-AUTH-16 | Each person shall choose a theme (Standard or FUI), a mode for Standard (follow device, light, dark) and whether interface sounds play. The choice shall apply before first paint. | Must |
| FR-AUTH-17 | Each person shall be able to edit their name, phone, title and profile photo (PNG, JPG or WebP up to 2 MB). Email, role and level are not self-editable. | Must |

### 3.2 Roles and permissions (ROLE)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-ROLE-01 | Every person shall hold exactly one role and one permission level, independently. Both are global, not per entity or per project. | Must |
| FR-ROLE-02 | The system shall be seeded with roles CEO, COO, CTO, CHRO (default Superadmin, shared Superadmin colour) and Researcher, Research Assistant, Software Developer (default Member, own colours). | Must |
| FR-ROLE-03 | Only Superadmins shall create roles, rename them, change colours and default levels, and assign roles, levels and entities to people. All such changes are audited. | Must |
| FR-ROLE-04 | A person's name shall appear in their role colour everywhere, with a text badge. An Admin whose role is not a Superadmin role shall show a small admin marker. | Must |
| FR-ROLE-05 | The role colour picker shall check contrast before saving. | Should |
| FR-ROLE-06 | The permission matrix in section 3.13 shall be enforced on the server for every request. | Must |

### 3.3 Projects (PROJ)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-PROJ-01 | Only Admins and Superadmins shall create projects. A project has name, description, entity tag, status, members, one or more Leads and exactly one Overseer. | Must |
| FR-PROJ-02 | Creating a project shall also create its chat channel and first board, and add its members to the channel. | Must |
| FR-PROJ-03 | A project shall be visible only to its members. Admins and Superadmins see and work in every project. | Must |
| FR-PROJ-04 | Leads and the Overseer shall manage members, boards, project settings and meetings. | Must |
| FR-PROJ-05 | Projects shall be archived (board becomes read-only) and restored, never deleted. | Must |
| FR-PROJ-06 | A project shall hold one or more boards. Boards hold lists; lists hold cards. Lists and cards can be reordered by drag and drop and by keyboard. Lists may have a card limit. | Must |
| FR-PROJ-07 | Each card shall have a reference (for example `SCR-46`), title, description, assignees, start and due dates, labels, checklists, attachments, cover image, comments with @mentions, watchers and an activity history. | Must |
| FR-PROJ-08 | Cards, lists and boards shall be archived and restored, never deleted. | Must |
| FR-PROJ-09 | Boards shall offer filters and search. | Must |
| FR-PROJ-10 | Each project shall have an activity feed and a Files tab collecting everything shared on cards and in the project channel. | Should |
| FR-PROJ-11 | Card and board templates. | Should |
| FR-PROJ-12 | A card linked in chat shall show a live preview (title, status, assignees). | Should |

### 3.4 Meetings (MEET)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-MEET-01 | Leads and the Overseer of a project shall create meetings for it. Admins may also create meetings outside any project (for example a town hall). | Must |
| FR-MEET-02 | A meeting shall have title, agenda, Dhaka date and time, duration, and either an online link or a physical place. | Must |
| FR-MEET-03 | Invitees shall be everyone in the project or specific members. There is no RSVP. | Must |
| FR-MEET-04 | Meetings may repeat daily, weekly or monthly with an interval and an end (date or count). Changes and cancellations apply to one occurrence or to this and following. | Must |
| FR-MEET-05 | Creating, changing or cancelling a meeting shall notify each invitee by email and by a direct message from the organizer. The project channel is not notified unless the organizer chooses to post there. | Must |
| FR-MEET-06 | Cancelled meetings shall stay on record. | Must |
| FR-MEET-07 | The organizer, Leads, Overseer and Admins shall be able to write meeting notes, add action items (assignee from the invitees, due date) and record attendance once the meeting has started. Invitees and project members read the notes. | Must |
| FR-MEET-08 | When creating a meeting, the system shall warn about invitees with a clashing meeting. | Should |
| FR-MEET-09 | A browser push reminder shall go out 15 minutes before a meeting, once. | Should |
| FR-MEET-10 | Meeting emails shall carry a calendar invite. | Should |
| FR-MEET-11 | Upcoming meetings shall show on the project page and in a personal "My meetings" list. | Must |

### 3.5 Chat (CHAT)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CHAT-01 | Conversations shall be project channels (automatic), company channels (public), private channels and direct messages (2 to 9 people). | Must |
| FR-CHAT-02 | Only Admins and Superadmins shall create channels. Anyone may start a DM with anyone. A channel may be read-only for Members (for example #announcements). | Must |
| FR-CHAT-03 | Project channels shall be visible to project members, Admins and Superadmins. Private channels and DMs shall be visible to their members only, Superadmins included. | Must |
| FR-CHAT-04 | Messages shall be delivered live over WebSocket. The client shall reconnect with backoff from 1 to 30 seconds. | Must |
| FR-CHAT-05 | Messages shall support text up to 4,000 characters, threads (optionally also posted to the channel), reactions, edit (with history), soft delete with Undo, pins, @mentions and @everyone (anyone may use it). | Must |
| FR-CHAT-06 | A retried send with the same client ID shall not post twice. A failed send shall keep its text. | Must |
| FR-CHAT-07 | Messages shall support photos, files and documents with previews, voice notes, link previews and project card previews. | Must |
| FR-CHAT-08 | GIFs, stickers and sound effects shall be supported. A sound effect plays only when tapped. | Must |
| FR-CHAT-09 | Chat shall show unread markers, a typing indicator and online or away status. Each person can mute a conversation. | Must |
| FR-CHAT-10 | **Clear Clutter**: a personal toggle, off by default, that hides GIFs, stickers, sound effects and emoji-only messages for that person only. Hidden messages collapse into a thin line; a hidden message that starts a thread stays visible. | Must |
| FR-CHAT-11 | Search shall cover every message the person may read: within one conversation, and across their most recently active conversations (up to 50 hits). | Must |
| FR-CHAT-12 | Saved messages per person. | Should |
| FR-CHAT-13 | A Superadmin shall be able to export any conversation, private ones included, only through an audited export with a stated reason. | Must |
| FR-CHAT-14 | Channels shall be archived, never deleted. | Must |
| FR-CHAT-15 | There shall be no voice or video calls. | Must |

### 3.6 Log Book (LOG)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-LOG-01 | Every person except those in a Log Book-exempt role (the CEO) shall write one entry per log week, as bullet points. | Must |
| FR-LOG-02 | An entry can be saved as a draft and submitted any time during the week. Drafts save automatically. | Must |
| FR-LOG-03 | An entry submitted after Thursday 23:59:59 Dhaka of its week shall be marked **Late**. Missed weeks can be filled in later. | Must |
| FR-LOG-04 | Submitted entries can be edited. Every edit shall be kept in a history visible to the writer and to Admins. | Must |
| FR-LOG-05 | On Friday at 10:00 Dhaka, the system shall send one reminder email per person per missing week. | Must |
| FR-LOG-06 | Until filled, a dismissible modal listing every missing week shall appear each time the person signs in. Nobody else is notified. | Must |
| FR-LOG-07 | Admins and Superadmins shall read every person's Log Book and see a grid of people by weeks (6 or 10) showing submitted, late, missing (red) and exempt. | Must |
| FR-LOG-08 | A Superadmin shall be able to send reminder emails to everyone in an entity with missing weeks. | Must |
| FR-LOG-09 | "Import from my cards" shall suggest bullets from cards the person moved to Done that week. | Should |

### 3.7 Finance (FIN)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-FIN-01 | Superadmins shall have full Finance access. Everyone else sees only their own expense requests, salary and payment status. | Must |
| FR-FIN-02 | A fund shall have name, type (grant, investment, client, internal), source, entity tag, total, start and end dates, linked projects and supporting files. | Must |
| FR-FIN-03 | Each fund shall have budget heads with allocated amounts. Each head shows allocated, spent and remaining, with a warning near the limit and when overspent. | Must |
| FR-FIN-04 | Each fund shall have a sheet of income and expenses. An expense records date, amount, budget head, description, payee, receipt, optional project and who entered it. | Must |
| FR-FIN-05 | Finance records shall never be deleted or silently overwritten. Every change keeps who, old value and new value. A mistaken transaction is voided: it stays on the sheet and counts for nothing. | Must |
| FR-FIN-06 | An ended month can be **closed**, in order (every earlier month first). Changes dated in a closed month shall be refused until a Superadmin reopens it with a reason. | Must |
| FR-FIN-07 | The overview shall show all funds combined (received, spent, balance, monthly spending) with breakdowns by fund and by budget head, filterable by entity. | Must |
| FR-FIN-08 | Expense requests: any person submits amount, purpose, date, receipt and optional project. They can withdraw a pending request (with Undo). | Must |
| FR-FIN-09 | A Superadmin who is not the requester shall approve or reject a pending request (rejection needs a reason shown to the requester). | Must |
| FR-FIN-10 | Marking an approved request **Paid** shall require a fund and budget head and record the expense in the same transaction. The requester sees every status change. | Must |
| FR-FIN-11 | Each person has a fixed monthly salary (no bonuses, deductions or advances for now). Each person sees only their own salary months and payment status. | Must |
| FR-FIN-12 | Recording a salary payment shall create the person's payslip in the Document Hub. | Should |
| FR-FIN-13 | Any fund sheet shall be exportable as CSV, and as Excel or PDF built in the browser. | Must (CSV), Should (Excel, PDF) |
| FR-FIN-14 | Totals shall be computed from non-voided rows on every read, never stored. | Must |

### 3.8 Document Hub (DOC)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-DOC-01 | Admins and Superadmins shall have the same full access. Members see only their own issued documents and uploads. | Must |
| FR-DOC-02 | Each entity shall have its own letterhead, logo, colours, footer, signatories and reference number format. A document is issued by one entity. | Must |
| FR-DOC-03 | Document types at launch: payslip, offer letter, appointment letter, payment voucher, invoice, quotation, experience certificate, salary certificate, employment certificate, release letter, no-objection letter, notice or memo. | Must |
| FR-DOC-04 | Issuing shall follow: pick type, entity and person; fields pre-fill from the profile and Finance records; type the rest; preview; issue. | Must |
| FR-DOC-05 | Drafts can be saved, edited and discarded (with Undo). | Must |
| FR-DOC-06 | Issuing shall assign a unique reference number per entity, type and year, store a SHA-256 hash, lock the document and notify the person. | Must |
| FR-DOC-07 | The PDF shall be rendered in the issuer's browser from shared templates, so the preview always matches the issued file. | Must |
| FR-DOC-08 | Issued documents cannot be edited. A correction creates a new revision linked to the old one. Revoking is permanent and needs a reason; the document stays on record. | Must (revoke), Should (revise) |
| FR-DOC-09 | Each document shall carry a QR code to a public verification page that shows type, entity, issue date, holder initials and status, never the content. The page is rate limited per IP. | Must |
| FR-DOC-10 | Each person shall have a private folder of generated documents and uploaded files (CV, NID, certificates, contracts, NDAs). | Must |
| FR-DOC-11 | Signature images shall be stored securely and placed only on documents an Admin or Superadmin issues. | Must |
| FR-DOC-12 | Admins and Superadmins can add new document types and templates. | Should |

### 3.9 Dashboards (DASH)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-DASH-01 | Every person shall have a Home page: greeting, their cards overdue or due within 7 days, this week's Log Book state, meetings today and in the next 7 days, and notifications. Superadmins also see approvals waiting. | Must |
| FR-DASH-02 | Admins and Superadmins shall have one entity dashboard with an entity filter (All, Solutions, Lab) and entity badges. | Must |
| FR-DASH-03 | The dashboard shall show active projects (status, Leads, Overseer), overdue cards, the Log Book grid for the last 6 weeks, meetings in the next 7 days and the team. | Must |
| FR-DASH-04 | Superadmins only shall also see the finance summary, expense requests waiting and recently issued documents. | Must |

### 3.10 Notifications (NOTE)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-NOTE-01 | Notifications shall arrive through an in-app notification center, email and browser push on desktop and mobile, per the event matrix below. | Must |
| FR-NOTE-02 | The notification center shall filter by unread, mentions, approvals and Log Book, mark read and unread (with Undo), and page through history. | Must |
| FR-NOTE-03 | Each person shall turn individual event and channel cells on or off, except cells fixed by rule. | Must |
| FR-NOTE-04 | Each person shall be able to set quiet hours for push. | Should |
| FR-NOTE-05 | On iPhone the app shall guide the person once through adding Big Brain to the home screen so push works. | Must |

**Event matrix**

| Event | In-app | Email | Push |
| --- | --- | --- | --- |
| Account invite | | Yes | |
| Direct message, @mention, @everyone, thread reply | Yes | | Yes |
| Meeting invite, change or cancellation | Yes (DM from organizer) | Yes | Yes |
| Meeting starting in 15 minutes | | | Yes |
| Card assigned, due soon or overdue | Yes | | Yes |
| Log Book missing (Friday 10:00) | Modal at sign-in | Yes | |
| Expense request submitted (to Superadmins) | Yes | | Yes |
| Expense request approved, rejected or paid | Yes | Yes | Yes |
| Document issued to you | Yes | Yes | |
| Password reset requested (to Superadmins) | Yes | | Yes |
| Sign-in from a new device | | Yes | |

### 3.11 Audit log (AUD)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AUD-01 | The audit log shall be append-only: never edited, never deleted. Each row records actor, action, target, time, IP and user agent. | Must |
| FR-AUD-02 | Audited actions: role, level and entity changes; invites; deactivation and reactivation; password and 2FA resets; forced logouts and ending someone else's session; recovery code regeneration; every finance create, edit, void, month close and reopen, and expense decision; document issue, revoke and revision; views of finance records and of other people's documents; chat exports; restores from Trash; audit log exports. | Must |
| FR-AUD-03 | The audit row shall be written in the same transaction as the change it records. | Must |
| FR-AUD-04 | Superadmins shall read, filter (actor, action, person, date range, text) and export the audit log as CSV. The export itself is audited. | Must |

### 3.12 Data safety and system pages (SYS)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-SYS-01 | Nothing shall be hard-deleted. Soft-deleted items disappear from lists and appear in a Trash view where Admins and Superadmins can restore them. | Must |
| FR-SYS-02 | Cards, Log Book entries, finance records and documents shall keep an edit history written in the same transaction as the change. | Must |
| FR-SYS-03 | The system shall provide a not-found page, a no-access page, an offline page and an install guide for iPhone push. | Must |
| FR-SYS-04 | A command menu (Ctrl+K) and global search across projects, chat, people and pages. | Must |
| FR-SYS-05 | Superadmins shall be able to export all data. | Should |

### 3.13 Permission matrix

| Capability | Member | Admin | Superadmin |
| --- | --- | --- | --- |
| Invite, reset passwords and 2FA, deactivate | No | No | Yes |
| Roles, colours, permission levels, entities | No | No | Yes |
| Create projects | No | Yes | Yes |
| See and work in projects | Own only | All | All |
| Read all Log Books | No | Yes | Yes |
| Entity dashboard | No | Yes | Yes, with finance |
| Finance | Own requests, salary, status | Own requests, salary, status | Full |
| Document Hub | Own documents | Full | Full |
| Private channels and DMs | Own only | Own only | Own only, plus audited export |
| Audit log | No | No | Yes |

Inside a project, Leads and the Overseer manage members, boards, settings and meetings, whatever their level.

---

## 4. External interface requirements

### 4.1 User interface

| ID | Requirement |
| --- | --- |
| IF-UI-01 | Two themes from one codebase: **Standard** (default; light, dark or follow device; amber accent) and **FUI** (optional; dark only; signal green). Every screen shall work in Standard light, Standard dark and FUI (decision 0008). |
| IF-UI-02 | All colours, radii, shadows and fonts shall come from design tokens in `packages/design-system`. No hard-coded values in components. |
| IF-UI-03 | Icons shall be Lucide only, from the vocabulary in `icons.json`. Icons sit next to words; icon-only buttons have a tooltip and an accessible name. |
| IF-UI-04 | App shell: sidebar (232px, collapsing to a 64px rail; tab bar on phones), toolbar with page title, Dhaka time, entity filter, search, notifications, help and profile. |
| IF-UI-05 | Every list and table shall have loading (skeleton), empty (icon, title, one line, action) and error (what happened, Retry) states. |
| IF-UI-06 | One prominent (Solid) action per view. Labels are verb plus noun. Undo is preferred to confirmation; only irreversible actions ask first, repeating the verb, and the destructive button is never the default. |
| IF-UI-07 | Forms: visible labels, validate on blur, error text says how to fix it, clear the error as soon as it is fixed. |
| IF-UI-08 | Status always shows an icon and a word as well as a colour. |
| IF-UI-09 | Money shows as taka with lakh grouping (`৳1,25,000.00`) in tabular mono figures. Dates show as "Thu 20 Nov 2026"; times in Dhaka time. |
| IF-UI-10 | Copy uses sentence case, entity names "Solutions" and "Lab", plain module names, and no em dashes. |
| IF-UI-11 | Layouts shall work at desktop (1280px) and phone (390px) widths with no sideways scrolling. |

### 4.2 Software interfaces

| Interface | Use |
| --- | --- |
| `/api/v1/*` (JSON over HTTPS) | All app data. Contract in `docs/07-api/README.md`; shapes in `packages/types`; validation with shared Zod schemas in `packages/validation`. |
| `/api/auth/*` | Sign-in, 2FA and password routes, built on Better Auth. |
| `/ws/conversations/:id` | Live chat events: `message`, `message_updated`, `typing`. |
| Cloudflare D1, R2, Durable Objects | Storage. The web app reaches R2 only through short-lived signed URLs issued by the API. |
| Brevo transactional API | All email. Recipients batched into as few calls as possible. |
| Web Push (VAPID) | Browser push. |

### 4.3 API conventions

- JSON with `camelCase` fields; money as integer poisha (`amountPoisha`); timestamps as UTC ISO 8601; calendar dates as Dhaka `YYYY-MM-DD`.
- Long lists are cursor-paged (`cursor`, `limit` default 50, max 100).
- Invite and reset tokens travel in the request body, never in the URL.
- Errors use one shape: `{ "error": { "code", "message", "details" } }` with codes `invalid_input` (400), `unauthenticated` (401), `forbidden`, `two_factor_required`, `password_change_required` (403), `not_found` (404), `conflict` (409), `rate_limited` (429). Stack traces are never returned.

### 4.4 Communication interfaces

- HTTPS only. App and API on one origin, so no CORS. State-changing requests are accepted only from the app's own origin (`Origin` header check).
- WebSockets with Durable Object hibernation, so idle connections cost nothing.

---

## 5. Non-functional requirements

### 5.1 Security (SEC)

| ID | Requirement |
| --- | --- |
| NFR-SEC-01 | Every endpoint shall check, on the server: a signed-in session, the account is active, the permission level and, for project data, project membership. Hiding a control in the UI is never the protection. |
| NFR-SEC-02 | Passwords shall be hashed with PBKDF2-SHA256 (Web Crypto) with a per-user salt and a secret pepper, and the algorithm and parameters stored with each hash so it can be upgraded (decision 0003). |
| NFR-SEC-03 | Sessions shall be stored in D1 and sent as `HttpOnly`, `Secure`, `SameSite=Lax` cookies. |
| NFR-SEC-04 | 2FA secrets and recovery codes shall be stored encrypted. |
| NFR-SEC-05 | Files shall be private. Every download goes through an access check and a short-lived signed URL. No public buckets. |
| NFR-SEC-06 | Secrets (pepper, auth secret, TOTP key, Brevo key, VAPID private key, R2 keys) shall be Worker secrets, never committed. `.env.example` lists names only. |
| NFR-SEC-07 | Logs shall never contain passwords, tokens, 2FA codes, salaries or file contents. |
| NFR-SEC-08 | A request for something the user may not know exists shall return `not_found`, not `forbidden`. |
| NFR-SEC-09 | Data shall be encrypted in transit (TLS) and at rest (Cloudflare D1, R2 and Durable Objects). Chat is not end-to-end encrypted so it stays searchable (decision 0002). |
| NFR-SEC-10 | All external input shall be validated with a shared Zod schema. |

### 5.2 Performance and capacity (PERF)

| ID | Requirement |
| --- | --- |
| NFR-PERF-01 | Each API request shall use at most 10 ms CPU, at most 50 D1 queries and at most 50 subrequests. No heavy computation on the server: no PDF rendering, no image processing, no expensive loops. |
| NFR-PERF-02 | Requests shall never wait on email or push. Side effects go to an outbox worked by the Dispatcher Durable Object in chunks below the subrequest limit, with retries and backoff. |
| NFR-PERF-03 | Each scheduled job run shall only find work and hand it to the Dispatcher, within the 10 ms CPU limit. |
| NFR-PERF-04 | Images shall be compressed in the browser before upload. Per-file size limits are set per module. |
| NFR-PERF-05 | Static assets shall be served without running Worker code. |
| NFR-PERF-06 | Daily use shall stay within the free allowances: 100,000 Worker requests, 100,000 D1 row writes, 500 MB D1, 5 GB Durable Objects, 10 GB R2, 300 Brevo emails. A monthly check flags anything above 70%. |

### 5.3 Reliability and data integrity (REL)

| ID | Requirement |
| --- | --- |
| NFR-REL-01 | Writes that must succeed together (a change with its history and audit rows, issuing with its reference counter, marking paid with its transaction) shall run in one `db.batch()`, which D1 runs as a single transaction. |
| NFR-REL-02 | Money shall be stored and summed as integer poisha. Floats are never used for money. |
| NFR-REL-03 | Timestamps shall be stored in UTC. Business rules that mention a day or time (log week, deadlines, Friday 10:00, month close) shall be computed in Asia/Dhaka. |
| NFR-REL-04 | IDs shall be random and sortable (UUIDv7 or ULID), never sequential numbers exposed to users. Human-facing numbers (document references, card references, expense references) are separate fields. |
| NFR-REL-05 | Database recovery uses D1 Time Travel (7 days on the free plan). There is no off-site backup at launch (decision 0007); this shall be revisited before real finance data is entered. |
| NFR-REL-06 | Chat sends shall be idempotent by client ID; chat clients reconnect automatically. |

### 5.4 Usability and accessibility (UX)

| ID | Requirement |
| --- | --- |
| NFR-UX-01 | Every interactive element shall be keyboard reachable, with a visible focus ring and an accessible name. Drag and drop and hover actions shall also work from the keyboard and a menu. |
| NFR-UX-02 | Targets shall be at least 24px, and 44px on touch screens. |
| NFR-UX-03 | Colour shall never be the only signal. Role colours also show a text badge. |
| NFR-UX-04 | Each page shall have exactly one `h1`. |
| NFR-UX-05 | People's work shall be kept: drafts auto-save and failed sends keep their text. |
| NFR-UX-06 | Design follows WCAG 2.2, Apple's Human Interface Guidelines and the UX principles in `docs/04-design/README.md`. |

### 5.5 Maintainability (MAINT)

| ID | Requirement |
| --- | --- |
| NFR-MAINT-01 | TypeScript strict mode everywhere. No `any` without a comment explaining why. |
| NFR-MAINT-02 | Code is organised by module, with the same module names in `apps/web/src/modules` and `apps/api/src/modules`. A module calls another only through its exported service functions. |
| NFR-MAINT-03 | Shared types, constants and schemas live in `packages/types`, `packages/shared` and `packages/validation`, used by both the API and the web app. `apps/worker` shares data access with `apps/api` only through `packages/`. |
| NFR-MAINT-04 | Dependencies are pinned to exact versions. pnpm workspaces. |
| NFR-MAINT-05 | Hard-to-reverse technical choices get a numbered decision record in `docs/17-decisions/`. Schema and endpoint changes update `docs/08-database/` and `docs/07-api/`. |

### 5.6 Portability and installability (PORT)

| ID | Requirement |
| --- | --- |
| NFR-PORT-01 | The web app shall be a static export with no server rendering (decision 0004). Record pages read IDs from the query string (for example `/projects/board?id=`). |
| NFR-PORT-02 | The web app shall be an installable PWA with a service worker for Web Push and offline caching of build assets. |
| NFR-PORT-03 | Fonts shall be self-hosted so the app works offline. |

---

## 6. Data requirements

The full data model is in `docs/08-database/README.md`. Summary:

| Area | Main tables | Notes |
| --- | --- | --- |
| Accounts | `user`, `session`, `two_factor`, `invites`, `password_reset_requests`, `login_throttle`, `user_entities` | `user` extends Better Auth with role, level, status and appearance |
| Roles and entities | `roles`, `entities` | Two entities; roles flag `logbook_exempt` and `is_superadmin_role` |
| Projects | `projects`, `project_members`, `boards`, `lists`, `cards` and card child tables, `card_history` | Fractional `position` for ordering |
| Meetings | `meeting_series`, `meetings`, `meeting_invitees`, `meeting_action_items`, `meeting_reminders_sent` | Occurrences stored only once changed |
| Chat | D1: `conversations`, `conversation_members`, `saved_messages`, `chat_exports`. Durable Object: `messages`, `message_edits`, `reactions`, `pins` | Messages live in one Durable Object per conversation (decision 0006) |
| Log Book | `logbook_entries`, `logbook_entry_history`, `logbook_reminders` | Unique per person per week |
| Finance | `funds`, `budget_heads`, `transactions`, `finance_months`, `expense_requests`, `salaries`, `salary_payments`, each with history tables | Totals computed, never stored |
| Documents | `document_types`, `signatories`, `reference_counters`, `documents`, `document_history`, `person_files` | Issued rows locked with SHA-256 |
| Notifications | `notifications`, `notification_preferences`, `notification_settings`, `push_subscriptions`, `outbox` | Outbox drives the Dispatcher |
| Shared | `files`, `audit_log` | Every R2 object has a `files` row |

**Data rules**

- Standard columns: `created_at`, `updated_at`, `created_by`, `deleted_at`, `deleted_by`. Queries exclude soft-deleted rows by default.
- Timestamps are integer Unix milliseconds (UTC) named `*_at`; Dhaka calendar dates are text `YYYY-MM-DD` named `*_on`; money is integer `*_poisha`.
- Enums are text columns with a CHECK constraint.
- Retention: everything is kept indefinitely. The only rows ever removed are revoked Better Auth sessions.

---

## 7. Constraints and assumptions

### 7.1 Constraints

| ID | Constraint | Source |
| --- | --- | --- |
| C-01 | Runs entirely on Cloudflare's free plan, at zero cost. | Decision 0001 |
| C-02 | TypeScript everywhere: Next.js static export, Hono on Workers, D1 with Drizzle, R2, Durable Objects, Cron Triggers, Better Auth, Brevo, Web Push. | Decision 0001 |
| C-03 | 10 ms CPU, 50 D1 queries and 50 subrequests per invocation; 5 Cron Triggers per account. | Decision 0001 |
| C-04 | Password hashing lighter than full-strength guidance, offset by 2FA, rate limits and a pepper. | Decision 0003 |
| C-05 | No Server Actions, server rendering or Next.js image optimisation. | Decision 0004 |
| C-06 | PDFs rendered in the browser. | Decision 0005 |
| C-07 | Chat messages stored in Durable Objects, not D1. | Decision 0006 |
| C-08 | No off-site backup at launch. | Decision 0007 |
| C-09 | Two themes, one component library, no Material Design or component libraries that impose their own look. | Decisions 0008, 0010 |
| C-10 | Lucide icons only, pinned version. | Decision 0009 |
| C-11 | BDT only. Asia/Dhaka for all business rules. | Feature plan |

### 7.2 Assumptions

- A few dozen users, so free-plan allowances are enough for years. If a limit is reached, the Workers Paid plan ($5 per month) raises it without design changes.
- Every user has a working email address and a modern browser.
- Superadmins act in good faith; the audit log provides accountability, not prevention.

### 7.3 Scheduled jobs

| Cron (UTC) | Dhaka time | Job |
| --- | --- | --- |
| `0 4 * * 5` | Friday 10:00 | Log Book reminder emails, one per missing week |
| `*/5 * * * *` | Every 5 minutes | 15-minute meeting reminders, card due-soon and overdue notifications, next occurrence of repeating meetings |
| `0 18 * * *` | Daily 00:00 | Expire invites, setup links and temporary passwords; remove expired sessions and stale push subscriptions |

---

## 8. Acceptance criteria

A release meets this SRS when:

1. **Permissions:** every endpoint has passing tests as Member, Admin, Superadmin and a Member outside the project. Private channels and DMs are refused to Superadmins outside the audited export.
2. **Log Book:** tests pass for Dhaka week boundaries, the Thursday 23:59:59 deadline, late marking, the CEO exemption and one reminder per missing week.
3. **Finance:** tests pass for integer poisha sums, budget head remaining, overspend warnings, closed months refusing changes, and history plus audit rows on every change.
4. **Documents:** reference numbers never repeat, issued documents cannot be edited, revisions link to the previous version, the verify page shows no content.
5. **Auth:** invite expiry, single-use temporary passwords that force a change, 2FA required for Admins, sign-in lockout.
6. **Soft delete:** deleted items leave lists, appear in Trash and restore cleanly.
7. **End-to-end flows pass in a real browser:** invite and first sign-in; 2FA setup; create a project and card, assign and move it; send a chat message with a file and reply in a thread; toggle Clear Clutter; submit a Log Book entry; expense request from submit to paid, appearing on the fund sheet; issue a document and verify it by QR.
8. **Every page** works in Standard light, Standard dark and FUI at 1280px and 390px, end to end by keyboard, with loading, empty, error and no-access states reachable.
9. No server request exceeds the free-plan CPU, query or subrequest limits under normal use.

---

## 9. Out of scope

**Not included**

- Leave and attendance
- Onboarding and offboarding checklists
- Voice and video calls
- Meeting RSVP
- End-to-end encryption in chat
- Bonuses, deductions and advances in salaries

**Ideas for later**

- Cross-module global search across projects, chat, logs and documents
- Announcements board with "I've read this"
- Wiki and knowledge base
- People directory and org chart
- Equipment and asset register
- "Ask Big Brain": an AI assistant over projects, logs and documents
- Full-strength password hashing on the Workers Paid plan

---

## 10. Open items

| Item | Owner | Blocks |
| --- | --- | --- |
| Production domain | Superadmins | Deploy, email links, push |
| Brevo "from" address | Superadmins | All email |
| Real team list for seed data | Superadmins | Go-live |
| Letterhead templates for Solutions and Lab | Design | Issuing real documents |
| Off-site backup (decision 0007) | Engineering | Entering real finance data |
| Chat API choices still to confirm (see `docs/07-api/README.md`) | Engineering | Chat backend |
| Endpoints marked *planned* in the API contract (funds and budget head editing, salary setup and payments, document revisions, saved messages, chat export, channel management) | Engineering | Full launch scope |

---

## 11. Traceability

| Module | Requirements | Feature plan section | API section | Implementation status (18 Nov 2026) |
| --- | --- | --- | --- | --- |
| Accounts and security | FR-AUTH-01 to 17 | Accounts & Security | Sign-in, password and 2FA; Accounts & Security | Frontend on mock; backend not started |
| Roles and permissions | FR-ROLE-01 to 06 | Roles & Permissions | Roles & People | Frontend on mock; backend not started |
| Projects | FR-PROJ-01 to 12 | Projects | Projects | Frontend on mock; backend not started |
| Meetings | FR-MEET-01 to 11 | Meetings | Meetings | Frontend on mock; backend not started |
| Chat | FR-CHAT-01 to 15 | Chat | Chat | Frontend on mock with WebSocket client; backend not started |
| Log Book | FR-LOG-01 to 09 | Log Book | Log Book | Frontend on mock; backend and cron not started |
| Finance | FR-FIN-01 to 14 | Finance | Finance | Frontend on mock; backend not started |
| Document Hub | FR-DOC-01 to 12 | Document Hub | Document Hub | Frontend and browser PDF templates on mock; backend not started |
| Dashboards | FR-DASH-01 to 04 | Entity Dashboards | Dashboards | Frontend on mock; backend not started |
| Notifications | FR-NOTE-01 to 05 | Notifications | Notifications | Frontend on mock; Dispatcher and push not started |
| Audit log | FR-AUD-01 to 04 | Data Safety | Audit log | Frontend on mock; backend not started |
| Data safety and system pages | FR-SYS-01 to 05 | Data Safety | Shared | System pages built; Trash and export not started |
