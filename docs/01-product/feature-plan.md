# Big Brain: Feature Plan

Nov 18, 2026 · Misbah Khan

> Source of truth for the live, editable version: [Big Brain: Feature Plan](https://claude.ai/artifact/QD1nazyjFxoMCNUFCBybeP)

## Overview

Big Brain is one invite-only internal platform for both Big-Matrix Solutions and Big-Matrix R&D Lab. It holds people, projects, chat, weekly logs, finance and official documents in one place, so it works as the company's shared memory.

**Modules**

1. Accounts & Security
2. Roles & Permissions
3. Projects (Trello-style)
4. Meetings
5. Chat (Slack-style)
6. Log Book
7. Finance
8. Document Hub
9. Entity Dashboards
10. Notifications

**Guiding principles**

- **Invite only.** Nobody can sign up on their own; a Superadmin adds every account.
- **Nothing is lost.** Soft delete, edit history and backups everywhere, because the data is critical.
- **Least access.** People see only what their permission level and project membership allow.
- **One platform, two entities.** Projects, finance and documents carry an entity tag (Company, Lab or both). Entities are only visible to Admins and Superadmins.

## Roles & Permissions

Every person has a **role** (their designation, shown as a colored badge) and a **permission level** (what they can do). The two are separate, so a Researcher can be given Admin permission and still show as Researcher.

**Permission levels**

- **Member**: the default for everyone.
- **Admin**: can see and work in every project, read all Log Books and view entity dashboards.
- **Superadmin**: full control, including Finance, user accounts and roles.

**Roles at launch**

| Role | Default permission | Badge color |
| --- | --- | --- |
| CEO | Superadmin | Shared Superadmin color |
| COO | Superadmin | Shared Superadmin color |
| CTO | Superadmin | Shared Superadmin color |
| CHRO | Superadmin | Shared Superadmin color |
| Researcher | Member | Own color |
| Research Assistant | Member | Own color |
| Software Developer | Member | Own color |

**Rules**

- Only Superadmins can create roles, rename them, change their colors and assign roles or permission levels to people.
- Each person holds exactly one role. Roles and levels are global: the same everywhere, not per entity or per project.
- The role color is applied to the person's name everywhere it appears (chat, cards, comments, profile), Discord-style. A person with Admin permission whose role is not a Superadmin role gets a small admin marker next to their badge.
- The CEO is exempt from the Log Book; every other role must log weekly.
- *Recommendation:* every role or permission change is written to an audit log (who, what, when).
- *Recommendation:* the last remaining Superadmin cannot be demoted or deactivated, so the system can never be locked out.

**What each level can do**

| Capability | Member | Admin | Superadmin |
| --- | --- | --- | --- |
| Invite users, reset passwords, deactivate accounts | No | No | Yes |
| Create roles, set colors, assign roles and levels | No | No | Yes |
| Create projects | No | Yes | Yes |
| See projects | Only ones they belong to | All | All |
| Work in any project | No | Yes | Yes |
| Read everyone's Log Book | No | Yes | Yes |
| Entity dashboards | No | Yes | Yes |
| Finance module | Own requests, salary and status only | Own requests, salary and status only | Full |
| Document Hub | Own documents only | Full | Full |

## Accounts & Security

Accounts are invite-only, like seats in a Google Workspace organization: a Superadmin creates each one, and the person finishes setup from an email link.

**Invite flow**

1. A Superadmin enters the person's name, email, role and permission level.
2. Big Brain sends an invite email with a one-time setup link.
3. The person sets their password, fills their profile and (optionally) sets up 2FA.
4. Public signup is disabled entirely.

**Sign in and 2FA**

- Sign in with email and password.
- The sign-in email is view only in Settings. A Superadmin can change their own with the edit icon beside the field; everyone else asks a Superadmin. The old address gets a notice and the change is audited.
- 2FA methods: authenticator app (recommended) and email code (fallback). A person can enable both.
- 2FA is **mandatory** for Admin and Superadmin. Anyone promoted to those levels must set it up before continuing.
- For everyone else 2FA is optional. If it is off, a dismissible reminder modal appears after every fresh email-and-password sign-in. It does not appear when an existing session is restored.

**Account recovery**

- **Passkeys:** anyone can add up to 10 in Settings, Security, after typing their password. A passkey signs in on its own, without email, password or 2FA code, because the device checks a fingerprint, face or PIN each time. The password keeps working. Adding or removing one sends an email and is audited. Passkeys do not replace setting up 2FA for Admins and Superadmins, which still protects their password. A Superadmin can remove all of someone's passkeys (lost or stolen device) but can never add one for them.
- **Recovery codes** are shown once when 2FA is set up, for use if the phone is lost.
- **Password reset:** a self-service "forgot password" email link covers everyday cases. As a backup, the person asks a Superadmin, who generates a temporary password that is emailed to the person automatically (the Superadmin never sees it). The person signs in with it and must set a new password before doing anything else.
- *Recommendation:* the temporary password works once and expires after 24 hours.
- *Recommendation:* a Superadmin can also reset someone's 2FA if they lose both their phone and their recovery codes.

**Sessions and accounts**

- Each person sees their active sessions (device, browser, last active) and can log out other devices.
- Superadmins can force-logout or deactivate any account.
- People who leave are **deactivated, never deleted**. Their messages, cards, logs and documents stay, marked as from a deactivated user.
- *Recommendation:* temporarily lock an account after repeated failed sign-ins, and email the person when their account is used from a new device.

**Appearance and sounds**

- Each person picks a theme in their profile: **Standard** (the default, calm and Apple-like) or **FUI** (futuristic, dark only). See decision 0008.
- Standard follows the device's light or dark setting, or can be pinned to Light or Dark.
- Interface sounds are off by default in Standard and can be switched on. FUI has its own sound set with a mute. Chat sound effects people send each other are separate and play only when tapped.

## Projects

Projects work as a full Trello clone, with one addition: each project has its own chat channel. A project can hold several boards.

**Project basics**

- Only Admins and Superadmins can create projects.
- Each project has a name, description, entity tag (Company, Lab or both), status, members, one or more **Leads** and exactly one **Overseer**.
- Leads and the Overseer have the same permissions inside the project: manage members, create and archive boards, edit project settings and call meetings.
- Each project gets a chat channel automatically, and its members are added to it.
- The Projects list opens with the project that changed last on top. A person can drag projects into their own order (or use Move up, Move down and Move to top in the project's menu); from then on that order stays, for them only, and new projects go last. Sorting by a column header is temporary; "Show my order" goes back.
- A number on a project counts the person's unread notifications about it: assigned or mentioned on a card, comments, due dates, and mentions in its chat channel. Pressing it lists them. Opening the card, or reading the channel, clears them, in the bell too.

**Who sees what**

- A project is visible only to its members. A person can belong to many projects and sees all of them.
- Admins and Superadmins can see and work in every project.
- All boards inside a project are visible to every project member.

**Trello features to match**

- Boards, lists and cards with drag and drop
- Card details: description, assignees, start and due dates, priority (Low, Medium or High: the top bar of the card on the board is tinted by it and names it; filter and list column too; labels are no longer shown), checklists, attachments, cover image, comments and activity history
- Pictures: the Add a card form takes pictures (button, paste or drop; PNG, JPG, WebP or GIF, up to 25 MB each). They upload when the card is added and become its attachments. Project notes take pictures in the text the same way, up to 10 MB each; a note's pictures are visible only to people who can read the note.
- **Relief:** a person someone else assigned to a card can ask to be relieved from it, with a reason (at least 10 characters), until 24 hours before the card is due (due means 18:00 Dhaka on the due day). They cannot take themselves off such a card in the form.
  - The person who assigned them is told and answers on the card: give it to another project member (or nobody for now), or decline. A Lead, the Overseer or an Admin can answer too; they are told instead when it is not known who assigned the person, or that person can no longer open the project. The requester stays on the card until then, can withdraw, and is told the answer.
  - From 24 hours before the due time the card says "PoNR reached", with "Point of No Return" as its tooltip, and nobody can ask any more. A request sent before that can still be answered. A card without a due date has no such limit. Finished cards (Done and review lanes) have no relief.
  - The reason is shown only to the person who asked and to those who can answer. The card's history says that relief was asked for and what came of it. Leads, Overseers, Admins and people who assigned themselves simply change the assignees.
- Watching cards, filters, search, card and board templates
- Archive and restore for cards, lists and boards

**Recommendations**

- A **Files** tab per project that collects everything shared on cards and in the project channel.
- Link a card inside chat and see a live preview (title, status, assignees).
- Notify assignees when a due date is close or passed.
- Projects are archived, never deleted. Archive project is in Settings and in each project's menu on the Projects list (Leads, Overseer, Admins, Superadmins), with Undo.
- Boards load the first 20 cards of each lane. A lane with more ends in "Load more (N left)", and the next page also loads when that button scrolls into view. The List view has the same button per lane. Lane counts and card limits always count every card. Filters and search first load the rest, so they never miss a card.
- Cards carry labels (coloured, per board) and a priority (Low, Medium, High). Both show on the card sheet, the board card, the list and the filters.
- Copy as prompt: the card sheet, the board card menu and the list row menu copy the whole card as Markdown for an AI coding agent: facts, description, checklist, attachment names (never the files), the last 10 comments, the source chat message and the card link, then a fixed task block (understand, explore, plan, implement, verify, report; do not commit or push unless asked). Built in the browser, about 20,000 characters at most; comments are trimmed first, then the checklist, never the description or the task block.
- **Send feedback** (Help menu, and More on phones) opens a short form: type (Bug, Idea, Other), title and details. Each one becomes a card in the To do lane of the project Big-Matrix OPS Development, created by the sender. A person can send 5 an hour.

## Meetings

Only Admins and Superadmins can call a meeting (for a project or outside one). Members and project Leads join the meetings they are invited to. Each invitee gets an email and a personal message from the organizer.

**Meet now (instant meeting)**

- Admins and Superadmins press **Meet now** (in the **New meeting** menu on the Meetings page), pick up to 8 people and start a call at once, with or without their camera. Nothing is scheduled.
- It opens (or reuses) the group message with those people, rings each of them on every device (with a push notification) unless they have Do not disturb on, and puts the caller in that group's voice room. The call shows in the group message when it ends.
- For more than 9 people, use a project or channel room.

**Project channel meeting**

- The meeting button in a project's chat starts or joins a voice room for that project. Only the project's members (and Admins and Superadmins) can join; nobody outside Big Brain can.
- A project's Lead or Overseer (and Admins) can **Invite** any active colleague into the running meeting, even someone who is not in the project. The colleague is notified with a link and can use that meeting only, not the project's channel. The invite ends when the meeting does.

**Guest meetings (outside collaborators)**

- **Guest meeting** on the Meetings page makes a link for people with no account (decision 0021). Only Admins and Superadmins can make one. Members do not see the button.
- The host sets a title, an optional start and end time (Dhaka time), a password or none, "anyone with the link can join" or a waiting room, the most people (10, 25, 50 or 100; default 10), guest chat, and "guests join muted".
- The link opens a public page: the guest enters a name (and the password), then joins the room. With a waiting room, the host admits or denies each guest from the room. Guests see only the meeting, never chat, files or people.
- Guests can come in 10 minutes before the start. At the end time the room closes for everyone, with a warning 5 minutes before, and the link says the meeting has ended. With no times it stays open until the host ends it.
- The host (and Superadmins) can mute or remove a guest, end the meeting for everyone, and copy the link or a ready-made invite. The Meetings page lists your guest meetings.
- Host controls, like Google Meet: **Manage meeting** in the room lists everyone with Mute, Spotlight, Make co-host, Remove and Block (guests). The host can mute all (people can unmute themselves again), admit all waiting guests, lock the meeting to new guests, and switch screen sharing, chat, guest microphones and guest cameras on or off. A spotlighted person is shown large to everyone. Co-hosts can do all of this except make co-hosts; the host cannot be muted, removed or blocked. A blocked guest cannot come back with the same token (a new link visit with a new name is a new guest).
- The host can email the link (and optionally the password) to up to 20 people, with an Add to Google Calendar link when the meeting has a start time, change or remove the password, or make a new link (the old one stops working; people already in stay). Someone who drops off and returns in the same tab goes straight back in without being admitted again.
- The join page offers an optional camera and microphone check, and a staff member who opens a guest link is offered "Join as staff" instead of joining as a guest. Superadmins see this month's guest usage. Cloudflare Turnstile can be switched on for the public join call.
- No recording, transcript or join history. The audit log records creating and ending a meeting and each admit or deny.

**Creating a meeting**

- Title, agenda, date and time (Dhaka time), duration, and a meeting link or physical location.
- Invitees: **everyone in the project** or **specific members**.
- Optional recurrence: daily, weekly, monthly or custom.
- No RSVP.

**Notifications**

- Every invitee gets an email and a direct message from the organizer in chat.
- The project channel is not notified automatically. The organizer can choose to also post it there, with @everyone if they want.
- Changing or cancelling a meeting notifies the same invitees the same way.

**Recommendations**

- Attach a calendar invite to the email so the meeting lands in Google Calendar or Outlook.
- Send a browser push reminder 15 minutes before the meeting starts.
- Add a meeting notes section the organizer fills after the meeting, visible to invitees.
- Show upcoming meetings on the project page and in a personal "My meetings" list.

## Chat

Chat is a Slack clone: channels, direct messages and threads. Messages are encrypted in transit and at rest, Slack-style, rather than end-to-end, so history stays searchable and new members can read past project discussion. Superadmins cannot browse private channels or DMs; they can only run an audited export, which is logged, when there is a real need.

**Conversations**

- **Project channels:** created automatically with each project; only project members (plus Admins and Superadmins) can see them.
- **General channels:** not tied to a project, for example "Lab General" or "Announcements". Created by Admins and Superadmins only; can be public (anyone can join) or private (invite only).
- **Direct messages:** anyone can DM anyone, one to one or a small group.

**Messaging features**

- Threads, with an option to also post the reply to the channel
- Reply to a message in the conversation itself: swipe it left on a touch screen, or press Reply. The reply shows who and what it answers; pressing that goes to the original. An edited or deleted original shows as it is now. The person answered gets a notification unless they muted the conversation. A reply to a secret message is seen only by the same people
- Reactions, edit and delete, pinned messages, saved messages
- @mentions and @everyone (anyone can use @everyone)
- Share photos, files and documents with previews; voice notes
- Link previews and project card previews
- GIFs come from KLIPY. The GIFs tab opens on Bangla memes, with quick searches for Natok, Bangla cinema, Cricket, Bollywood, Hera Pheri and Trending, and a search box that also takes Bangla
- GIFs, stickers and sound effects; a sound effect plays only when someone taps it
- Unread markers, typing indicator, online or away status
- Read receipts as in Messenger, in every channel, direct message and thread: each person's small round photo sits under the last message they have read, and moves down live as they read on. At most 4 photos show, then "+3"; pressing them opens the full list. Your own message says "Sent" until someone has read it. Under a secret message, people who cannot see it move along once they have read everything before it: their photos are faded and the list names them under "Cannot see this message". They do not count as having read it, and nothing shows them that it exists. Someone whose last read message is their own is not shown; neither are you. "Mark as unread" does not move your photo back. A thread has its own receipts: opening the channel does not count as reading its threads. The chat inside a meeting has none
- Search across every message the person is allowed to see
- Push notifications for chat messages have reply buttons: a Reply box where the device supports it (Chrome on Android) and two quick answers (such as Yes and No, or Okay and Thanks) picked by simple rules from the message. The answer is sent as the person without opening the app. Not on secret messages, thread replies or urgent messages. If sending fails the notification says so and opens the chat
- Writing helper: a one-press button under the message box (and in the card description) fixes grammar and polishes the wording with a free AI model, shows an "Improving" state, and has Undo. In chat, `/improve <message>` fixes the message and then sends it. Off for secret messages
- Names shown in their role color
- Voice rooms, DM calls and screen streaming (see Voice, Video and Streaming)

**Clear Clutter**

- A personal toggle, **off by default**, that changes only that person's view.
- When on, it hides GIFs, stickers, sound effects and emoji-only messages.
- *Recommendation:* hidden messages collapse into a thin line (for example "3 hidden") so replies to them still make sense, and a hidden message that starts a thread stays visible.

**Recommendations**

- Deleted messages are soft-deleted and kept in the backend history.
- Channels are archived, never deleted, so old project talk stays findable.

## Voice, Video and Streaming

Live voice rooms with the feel of Discord voice channels: drop in, talk, share a screen, drop out. Built in Big Brain's own design in both themes (decision 0016, `docs/01-product/voice-and-video-plan.md`). Media runs on Cloudflare Realtime and stays on the free plan; it is off until a Superadmin sets it up (`docs/12-deployment/voice.md`), and until then rooms say "Voice is not set up yet".

**Rooms**

- Voice happens in voice channels (Admins and Superadmins create them, for one project or for Company, Lab or everyone) and in DM calls. Text channels have no room. Chat's sidebar groups text and voice channels together in categories, Discord style (see voice-and-video-plan.md, "Update 2026-12-08").
- Anyone who can read and post in a conversation can join its room. Superadmins get nothing extra: they cannot join a private channel's room or a DM call they are not in.
- The chat list shows who is in each room (faces, Muted, Live, camera) without joining. Joining or leaving posts nothing; an ended DM call leaves one quiet line, "Call, 12 minutes".
- While connected, a dock stays on every page (foot of the side panel; a capsule above the tab bar on phones): room name, connection, mute, deafen, camera, Go live, leave.

**Talking**

- Join with the microphone on and the camera off ("Join muted" in Settings). Mute, deafen, voice activity with a sensitivity slider and a live meter, a speaking ring, volume per person from 0 to 200% and Mute for me, remembered on that device.
- Noise suppression and echo cancellation (the browser's own filters), join and leave sounds, a soundboard of short built-in sounds (Clear Clutter turns other people's off), music mode per room (128 kbps stereo, filters off), a connection panel, Ctrl Shift M and Ctrl Shift D.
- Rooms reconnect on their own after a drop and keep the person's place for 30 seconds.

**Video and streaming**

- Camera video with automatic quality per viewer (simulcast). A call with cameras uses the meeting layout: the speaker large with a timer, the others down the right edge, a call volume slider and round controls.
- **Go live:** stream a screen, window or tab, "Text and detail" (1080p, up to 15 fps) or "Motion" (720p, 30 fps), with tab or system sound in Chrome and Edge. Everyone else sees a 2 fps preview; only the stream you watch comes in full.
- **Watching:** theater view, the stream takes about 96% of the window, controls hide after 2.5 seconds without movement (never while focused), a handle on the right edge opens a fan of everyone else's cards, picture in picture and full screen.

**Several devices**

- One person can be in a room from several devices. Joining on a second device first shows "You're already in this room on your phone. If you join here, your phone stays in the room with its sound and microphone muted." with **Not now** and **Join here**. The other device stays in and shows "Sound is on your laptop now" with **Unmute here**. **Leave on all devices** is on the room page.

**DM calls**

- A call button in the DM header starts a voice or video call. It rings every device of the other people (a corner card in the app and a push notification) for 30 seconds: **Accept call**, **Decline call**, **Accept with camera**. A **Do not disturb** switch in Settings stops calls ringing. Channel rooms never ring.

**Moderation**

- Admins and Superadmins anywhere, and project leads in their project's room, can mute someone for the room (they can unmute themselves), move them to another room, or disconnect them. Every moderation action and every room switch goes to the audit log.

**Nothing is stored**

- No recording, no transcripts, no audio, video or screen content, and no join and leave history. Who is in a room exists only while the room is live. Media is encrypted in transit, not end to end (as chat, decision 0002).

## Log Book

Everyone except the CEO writes a weekly log of what they did, as bullet points, due by the end of Thursday (Dhaka time). A log week runs Sunday to Thursday.

**Writing a log**

- One entry per person per week, written as bullet points.
- It can be written or submitted any time during the week, not only on Thursday.
- Missed weeks can still be filled in later; they are marked **Late**.
- Submitted logs can be edited. Every edit is kept in a history that the writer and Admins can view.

**Reminders**

- If a week is not logged by the end of Thursday, one reminder email goes out on Friday at 10:00 Dhaka time.
- Until it is filled, a dismissible modal appears each time the person signs in, listing every missing week.
- Nobody else is notified; missing weeks show in red on the Admin view instead.

**Admin view**

- Admins and Superadmins can read every member's Log Book.
- A grid of people by weeks shows each week as submitted, late or missing (red).

**Auto-fill from cards**

- On Thursday at 18:00 (Dhaka) the week is filled in for everyone who has not written it: every card assigned to the person that is Done this week, in review, in progress or to do becomes a line ("Done and approved by ...: SCR-42 Title (Project)", "In progress: ...", "To do: ...").
- The entry counts as submitted on time, so no Friday reminder. It is marked auto-filled, and the person sees a note saying so.
- It can still be edited, added to or deleted like any entry (edits are kept in the history). Writing the week yourself earlier is still fine: the job leaves a week alone if it is already submitted or has lines in it.
- The CEO, people on leave all week and people with no cards are skipped.
- A card assigned or moved after Thursday 18:00 is not added by itself; "Import from my cards" adds the new ones.
- Home shows My cards first, then the Log Book.

**Recommendations**

- An "Import from my cards" button that suggests bullets from the person's cards (Done this week, in review, in progress, to do).
- Drafts save automatically, so nothing is lost if the tab closes.

## Finance

Finance tracks every taka coming in and going out, in BDT only. Superadmins have full access; everyone else sees only their own requests, salary and payment status.

**Funds**

- Any source of money is a fund: grants, investment, client payments, internal money.
- Each fund has a name, type, funder or source, entity tag, total amount, start and end dates, linked projects and supporting files (agreement, award letter).
- Each fund has approved **budget heads** (for example salary, equipment, travel) with an allocated amount.
- Superadmins can add new funds at any time.

**Fund sheet**

- Each fund has its own sheet listing income received and expenses.
- Each expense records date, amount, budget head, description, who was paid, receipt, linked project (optional) and who entered it.
- Per budget head: allocated, spent and remaining, with a warning when spending goes over.

**Overview page**

- All funds combined: total received, total spent, remaining and monthly spending.
- Breakdown by fund and by budget head.
- Entity is a filter and badge for now; all spending is combined across both entities.

**Salaries**

- Each person has a fixed monthly salary (no bonuses, deductions or advances for now), recorded in Finance each month.
- Each person sees only their own salary history and payment status.

**Expense requests**

1. Any member submits a request with amount, purpose, date, receipt, a **category** and a **project**. Categories follow the finance sheet: Data collection, Transportation, Equipment and Others (Salary is never requested). When the money is not for a project, the member picks **Other** and must write what it is for.
2. A Superadmin approves or rejects it, with a comment, or pays it right away (**Pay now** approves and pays in one step). Nobody approves or pays their own request.
3. When paying, the Superadmin picks the fund and budget head (the category suggests one), and it is recorded as an expense.
4. The request moves to **Paid** once reimbursed. The member sees each status change.

**Fund sheet (expense tracker)**

- Each fund or grant has a sheet laid out like the finance sheet's grant template, kept simple: **four numbers** (total award, total spent, remaining, budget used) with one line of PI, RAs, award ID and code; **Spending by category** (category, total spent, % of total); and the **Expense register** (Expense ID, Date, Category, Description, Vendor / payee, Amount, Receipt ref, Status). Funder, linked project and category budgets live in Edit details.
- Superadmins add a grant with **New grant** on the Finance overview, change it with **Edit details**, and add entries with **Add expense**. Expense IDs come from the fund code: `EXP-HT-001`, `EXP-HT-002`.
- The overview lists every fund in the **Master funding portfolio** (project, PI, RAs, duration, total award, spent, remaining, % burned, status) with portfolio totals and burn rate.

**Expense accounts**

- Approved money is added to the member's expense account, per project. Each account shows **Total** (approved plus paid), **Paid** and **Due** (approved, not paid yet).
- The expense account is separate from salary and is never merged with it.
- Every member sees their own account (My account tab). Superadmins see every member's account, sorted by project, with Other last (Member accounts tab).
- The Finance overview shows **Spending by project**: each project's expenses split into the sheet's five categories (Data collection, Transportation, Equipment, Salary, Others) with totals and shares. Budget heads map onto them: Travel is Transportation, Field work is Data collection, Software and Office are Others.

**Recommendations**

- Amounts are never silently overwritten: every change keeps who changed it, the old value and the new value.
- A month can be **closed** so its numbers can no longer change without a Superadmin reopening it.
- Export any fund sheet or the overview to Excel or PDF for funder reports.
- Recording a salary payment creates the person's payslip in the Document Hub automatically.

## Fund tracker

Superadmins track funding calls on a board before they become funds.

- Lanes: **Found** (calls worth applying for), **Applying**, **Applied** (the applied day is stamped), **Approved** and **Rejected** (with an optional reason; a card can move back to Found).
- Each card holds a title, funder, type (Grant, Fellowship, Award or prize, Investment, Contract or tender, Other), expected amount, closing deadline (tagged when it closes within 7 days or has passed), Company or Lab, a link to the call, an owner, an optional project and notes.
- Moving a card to Approved asks for the award amount, dates and fund code, then opens the fund in Finance with the five categories. The card links to it. Approved cards do not move.
- A summary strip shows money in the pipeline, approved this year, the success rate and the next deadline.
- Clicking a card opens its detail panel: every field, the files and the history ("Moved from Found to Applying", "Changed the amount"), with Edit details and Archive call. The panel has its own link (`/fund-tracker/?card=<id>`).
- Files: the call document, drafts, the submitted application or other files, up to 25 MB each. Removing a file has Undo; files are never deleted.
- Deadline reminders: 7 days and 1 day before a call in Found or Applying closes, at 09:00 Dhaka, the owner and team get an in-app notification, an email and a push, once each. Only Superadmins can open the board, so others get the reminder without the link. A call with nobody on it reminds every Superadmin. People can turn these off under "Funding call deadlines" in their notification settings.
- Each fund shows **Received** (income entries from the funder) and **still to receive** (award minus received), with **Record money received** on the fund page and Received and To receive columns in the portfolio.

## Git Organizer

One page, under Operations, that puts the organization's GitHub repositories in order. Decision: [0022](../17-decisions/0022-git-organizer-reads-github.md).

- Every repository of the organization is listed: name, description, language, private or public, last push, archived or not. The list is read from GitHub every hour and by the Refresh button.
- **Git projects** group repositories. They are separate from Projects. A repository is in one git project at most; the rest are in **Unsorted**.
- The page opens on Unsorted while anything is there, else on all repositories.
- Repositories archived on GitHub are hidden at first: lists, counts, search and Similar names leave them out. **Show archived** lists only the archived ones, with their own counts, and they can be moved and labelled the same way.
- Drag a repository, or a selection, onto a git project, or onto "New git project" to make one from them. "Move" does the same from the keyboard and on phones. Moves have Undo. Shift selects a range. A selection can span pages; repositories a filter hides never move.
- On a computer only the table scrolls: its header stays at the top and its pages (25, 50 or 100 each) at the bottom. Phones scroll the page.
- **Similar names** (in Unsorted) groups repositories that share a telling word in their names. Picking a group selects it and offers a git project of that name. It is a guess worked out in the browser; nothing moves until someone presses a button.
- Each repository can carry an environment (Production or Dev) and a note. These are ours; GitHub does not see them.
- Each person can put the git projects in their own order: drag them in the list, or use the menu beside a git project's title.
- A git project can be linked to a project. It is optional. Its repositories then show on that project's Overview, only for people who have the Git Organizer.
- Archiving a git project moves its repositories to Unsorted. Undo brings it back with its repositories.
- A repository that GitHub no longer lists stays, marked "Not found on GitHub", with its place and note.
- **Access:** Admins and Superadmins have it from the start and see everything. A Superadmin can give it to a Member and take it from anyone else, Admins and other Superadmins included, but not from themselves. Changes are audited. Everyone with access can organize.

## Leave

Everyone asks for leave in Big Brain instead of by message; Superadmins approve it; everyone sees who is off. Full plan: [leave-plan.md](leave-plan.md). Decision: [0017](../17-decisions/0017-leave-management.md).

- **Work week and year:** Sunday to Thursday (Asia/Dhaka). Leave counts working days only: weekends and company holidays are not counted. The leave year runs 1 January to 31 December; a request that crosses it is counted by year.
- **Types and yearly days:** Casual 10, Sick 14 (a medical note can be attached), Annual 15, Maternity 112 (shown only to people a Superadmin marks eligible; calendar days) and Unpaid (no limit). Superadmins add, rename, change or retire types, add holidays and adjust a person's balance with a note.
- **Half days:** a single day can be Morning or Afternoon (0.5 day). Balance = yearly days + adjustments - approved days; pending days show apart; no carry-over. Going over the balance is refused with the days left, except for Unpaid. A person cannot have two pending or approved requests on the same day.
- **Flow:** ask (type, days, reason of 3 to 500 characters, optional PDF or image up to 10 MB, optional cover person; the form shows the days used and the balance after), a Superadmin approves or declines with a reason, the person can withdraw while pending (Undo) and cancel approved leave before it starts (after that only a Superadmin). A Superadmin cannot approve their own request unless they are the only Superadmin (audited). Superadmins can also record leave for someone, approved at once.
- **Who sees what:** the team calendar shows Members and Admins "On leave" only; Superadmins and the person also see the type and reason. Sick and maternity reasons and attachments are for the person and Superadmins; viewing someone else's attachment is audited.
- **Screens:** Leave in the sidebar, between Log Book and Finance, with My leave, Team calendar, Requests (Superadmin) and Settings (Superadmin). Home shows "Off today"; People shows an "On leave" tag.
- **Log Book:** a week whose working days are all approved leave or holidays is not late or missing and gets no Friday reminder.
- **Notifications:** `leave_requested` (to Superadmins), `leave_decided` and `leave_cancelled`, with a Leave row in notification settings. The audit log records approve, decline, Superadmin cancel, record, balance adjustments, type, holiday and eligibility changes, and viewing someone else's attachment.

## Document Hub

The Document Hub generates and stores official documents, each on the issuing entity's own letterhead and design. Admins and Superadmins have the same full access to it.

**Entity templates**

- Company and Lab each have their own letterhead, logo, colors, footer, signatories and reference number format.
- A document is issued by one entity, chosen when it is created.

**Document types**

Issued to a person (they find it under **My documents**):

- HR letters: offer and appointment letters; experience, salary, employment and internship certificates; no-objection and release letters; probation confirmation, promotion, salary increment, warning, termination and recommendation letters.
- Payslip.
- Purchase requisition, cash advance requisition and advance settlement (the person asking).

Not tied to a person (the form names who it is for: payee, client, vendor or audience, and the title adds it, such as "Invoice, Delta Clinic Ltd"):

- Office order, for notices to staff.
- Payment voucher and money receipt.
- Quotation and invoice. VAT is optional: the issuer turns it off on the page, or sets the rate (usually 15%).
- Work order (Company only) and purchase order (Lab only).
- Certificate of participation (Lab only), for workshops and events.

Vouchers, requisitions, orders, quotations and invoices take line items (up to 30 rows of description, unit, quantity and unit price); totals and the amount in words are worked out from integer poisha. The issuer can change any wording on the page before issuing. Lab documents show the NSU seal by default and the issuer can turn it off.

Reference numbers name the department: HR, FIN (finance), ADM (office orders and participation certificates), PRC (procurement) and SAL (sales), as in BMS/SAL/2026/0144. Every department shares one sequence per entity per year.

*Admins and Superadmins can add new document types and templates later.*

**How a document is issued**

1. An Admin or Superadmin picks the type and entity, and the person for types issued to a person.
2. For a person, fields fill in automatically from their profile and Finance records (name, designation, salary, dates); the rest are typed in.
3. Preview, then issue as a PDF with a unique reference number and issue date.
4. For a person, they are notified and find it under **My documents**. Documents not tied to a person notify nobody; they live in the Hub.

**Storage**

- Each person has a document folder: generated documents plus uploaded files such as signed contracts or NDAs.
- Members see only their own documents; Admins and Superadmins see everyone's.

**Organising the Hub (built)**

- **Documents** in the sidebar is the Hub for Admins and Superadmins (Members see My documents). It lists issued letters, people's files and organisation files together, with a left rail: views (All, Drafts, Expiring in 30 days, Confidential for Superadmins, Archived), categories with counts, people and tags.
- Every document is filed under one category and carries any number of tags. Admins and Superadmins add, rename, retire and nest categories one level deep. Issued documents file themselves by type: letters under HR letters, payslips under Payroll, vouchers, receipts and advances under Finance, requisitions and orders under Procurement, quotations and invoices under Sales, office orders and participation certificates under Administration. People's own files go to Personal files.
- Search, filters and the open document live in the address. Several documents can be moved, tagged or archived at once.
- Opening a document, uploading and issuing all happen in side sheets. Issuing takes three steps: what and for whom, details, preview.
- Only a Superadmin can rename or move a member's own file. The member then sees a notice on that file in My documents: what changed, who changed it and when, for 30 days or until they dismiss it.
- Organisation files can be marked Confidential by a Superadmin: only Superadmins see them, and opening one is audited.
- Superadmins are reminded 30 and 7 days before anything with an expiry date expires.
- PDFs and images preview inside the document sheet; every document shows its history.
- Members see the organisation files linked to their projects on My documents, read only.
- The storage meter, file list and export below are built (Document Hub › Storage).

**Recommendations**

- Issued documents are locked. A correction creates a new revision, and the old one stays on record.
- A QR code on each document links to a verification page, so outside parties can confirm it is genuine.
- Signatories' signature images are stored securely and placed only on documents an Admin or Superadmin issues.

**Library**

One place for the organisation's own paperwork that is not generated in the app: MoUs, NDAs, contracts, funding applications, funding documents, disbursement forms and similar.

- Each library document has a title, a category, an entity (Company, Lab or both), an optional counterparty (the other organisation), optional links to a project and a fund tracker opportunity, an optional signed date and expiry date, tags and notes.
- Categories at launch: MoU, NDA, Contract, Funding application, Funding document, Disbursement form, Invoice, Other. Admins and Superadmins can add, rename and retire categories.
- Files are mostly PDFs and images, up to 25 MB each. Images are shrunk in the browser before upload. A document can hold several files, and replacing a file keeps the old one as an earlier version.
- Admins and Superadmins see and manage the whole library. A Member sees a library document only when it is linked to a project they belong to.
- Search and filter by title, category, entity, counterparty, project, tag and expiry ("expiring in 30 days").
- Nothing is deleted: removing a document archives it, and archived documents can be restored.
- Viewing and downloading follow **Viewing files** below. Opening another person's or a confidential document writes to the audit log.

**Storage meter and export (Superadmin)**

- A storage meter shows the space every stored file uses against the free 10 GB, split by module. At 8 GB Superadmins get a banner and a notification.
- **Download file list**: a CSV and a JSON of every stored file (name, module, entity, project, owner, uploaded date, size, checksum and storage key). This is the map that makes an export usable elsewhere.
- **Export all files** (Chrome or Edge on a computer): pick a folder and every file is saved into readable folders such as `Lab/Funding application/<title>.pdf`, one at a time, with progress. Running it again skips files already saved. Each export writes to the audit log.
- For moving to another server, the bucket can also be copied in one command with rclone; the steps live in `docs/13-operations/` (see decision 0018).

**Viewing files (whole app)**

- PDFs and images (PNG, JPG, WebP, GIF, AVIF) open inside the app in a viewer with **Download** and **Open in new tab**. PDFs render page by page so they work on phones and tablets.
- Every other file type is download only. The server never lets a browser display other types, so an uploaded web page or SVG cannot run inside the app.

## Entity Dashboards

One dashboard covers both entities, with an entity filter (All, Company, Lab) and entity badges on items. Only Admins and Superadmins can open it.

**Shown to Admins and Superadmins**

- Active projects with status, Leads and Overseer
- Overdue cards per project
- A card counts as finished when it sits in the Done lane or in a lane whose name contains "Review". Finished cards are not overdue, not "open" in counts and progress, and not listed as open work on a profile. Done stays the approval lane: it alone records who completed the card.
- This week's Log Book status, with missing weeks in red
- Upcoming meetings
- Team members and their roles

**Shown to Superadmins only**

- Finance summary: received, spent and remaining across funds
- Expense requests waiting for approval
- Recently issued documents

## Notifications

Notifications arrive through three channels: the in-app notification center, email, and browser push on both desktop and mobile browsers.

| Event | In-app | Email | Browser push |
| --- | --- | --- | --- |
| Account invite | | Yes | |
| Direct message, @mention, @everyone, thread reply | Yes | | Yes |
| Meeting invite, change or cancellation | Yes (DM from organizer) | Yes | Yes |
| Meeting starting in 15 minutes | | | Yes |
| Card assigned, due soon or overdue | Yes | | Yes |
| Log Book missing (Friday 10:00) | Modal at sign-in | Yes | |
| Expense request submitted (to Superadmins) | Yes | | Yes |
| Expense request approved, rejected or paid | Yes | Yes | Yes |
| Leave requested (to Superadmins), decided or cancelled | Yes | Yes | Yes |
| Document issued to you | Yes | Yes | |
| Password reset requested (to Superadmins) | Yes | | Yes |
| Sign-in from a new device | | Yes | |

**Superadmin activity email**

Superadmins get an email for every action in the app, not only for things addressed to them. Each event below can be set, per Superadmin, to **Instant**, **Hourly digest**, **Daily digest** (18:00 Dhaka) or **Off** in Settings > Notifications. Every event starts at Instant.

| Group | Events |
| --- | --- |
| People and access | Invite sent, invite accepted, role or level changed, account deactivated, offboarding started or finished, password reset requested, 2FA reset |
| Projects | Project created or archived, person added to or removed from a project, card created, card assigned, card moved to done, card comment, card overdue, file attached to a card |
| Meetings | Meeting scheduled, changed or cancelled, action item turned into a card |
| Log Book | Entry submitted, entry edited after submitting, entry late, Friday list of missing entries |
| Leave | Leave requested, approved, declined, cancelled or recorded by a Superadmin |
| Finance | Expense submitted, approved, rejected or paid; transaction recorded or edited; month closed or reopened; budget head changed; salary paid |
| Fund tracker | Opportunity added, stage changed, person assigned, deadline in 7 days, application submitted, fund opened |
| Documents | Document issued or revised, file uploaded to a person's folder, library document added, new version, archived, expiring in 30 days |
| Chat | Channel created or archived (never message content) |
| System | Storage past 8 GB, file export run, a scheduled job failed |

- The email says who did what, where, and when in Dhaka time, with a link to it. No salaries, passwords, codes or file contents in the email.
- A Superadmin never gets an email about their own action.
- Chat messages are never part of this email: Superadmins cannot read private channels or DMs (Security), and public channel messages would flood the inbox. Mentions of the Superadmin still follow their normal message settings.
- A digest is one email listing every event in the period, grouped as in the table, and is skipped when empty.
- **Daily email budget.** Brevo's free plan sends 300 emails a day for the whole app. Once 250 are sent in a day (Dhaka), Instant events switch to the hourly digest until midnight, and Superadmins see a banner saying so. Invites, password resets and sign-in codes always send instantly.
- Members' and Admins' own notifications work as in the table above. The new events are added to their settings only where the event is about them (for example, being added to a project).

**Recommendations**

- Each person can mute a channel or DM and set quiet hours for push.
- On iPhone, browser push only works after the person adds Big Brain to their home screen, so the app should guide them through that once.

## Data Safety

The two risks to design against are **losing data** and **data leaking**. Hosting and technical choices will be decided at the tech stack stage; these are the features the product needs either way.

**Against losing data**

- Soft delete everywhere, with a Trash that Admins and Superadmins can restore from.
- Edit history on cards, Log Book entries, finance records and documents.
- Automatic daily backups kept in a second location, with restores tested regularly.
- Full export of the data by Superadmins.

**Against leaks**

- Invite-only accounts and mandatory 2FA for Admins and Superadmins.
- People see only what their level and project membership allow.
- Files open only for signed-in people with access; no public file links.
- Deactivating an account ends all its sessions immediately.
- Data encrypted in transit and at rest.
- An audit log of sensitive actions: role changes, finance edits, documents issued, password resets, and who viewed finance records or someone else's documents.

## Out of Scope and Later Ideas

**Not included**

- Attendance (clock in and out)
- Onboarding and offboarding checklists
- Recording or transcribing calls
- Meeting RSVP
- End-to-end encryption in chat

**Ideas for later**

- Global search across projects, chat, logs and documents
- Announcements board with "I've read this"
- Wiki and knowledge base
- People directory and org chart
- Equipment and asset register
- "Ask Big Brain": an AI assistant that answers questions from projects, logs and documents

## Decisions

All 11 open questions were answered on 18 Nov 2026 and are written into the sections above.

| Question | Decision |
| --- | --- |
| Roles per person | One role only |
| Admin marker | Small marker next to the badge for Admins whose role is not a Superadmin role |
| Temporary password delivery | Emailed automatically; the Superadmin never sees it |
| Forgot password | Self-service email link, with Superadmin reset as backup |
| Who creates general channels | Admins and Superadmins only |
| Superadmin access to private channels and DMs | Audited export only |
| Log week | Sunday to Thursday |
| Who approves expense requests | Superadmins only |
| Payslips | Fixed monthly salary only |
| Admin access to Document Hub | Same full access as Superadmins |
| Extra document types at launch | Invoice and quotation |
