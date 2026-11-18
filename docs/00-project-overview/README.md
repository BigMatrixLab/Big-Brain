# Project Overview

Big Brain is the internal platform for **Big-Matrix Solutions** and **Big-Matrix R&D Lab**. It replaces scattered tools with one place for people, projects, chat, weekly logs, money and official documents, and becomes the shared memory of both organisations.

## Who uses it

| Group | What they do in Big Brain |
| --- | --- |
| Members (Researchers, Research Assistants, Software Developers) | Work on project boards, chat, write the weekly Log Book, submit expense requests, see their salary and documents |
| Admins | Everything Members do, plus see and work in every project, read all Log Books, issue documents, view dashboards |
| Superadmins (CEO, COO, CTO, CHRO) | Full control: accounts, roles, Finance, audited chat exports |

## The two entities

Both organisations share one installation. Projects, funds and documents carry an entity tag (Solutions, Lab or both). Each entity has its own letterhead and document numbering. Only Admins and Superadmins see entity tags and the entity dashboard.

## Modules

Accounts & Security, Roles & Permissions, Projects, Meetings, Chat, Log Book, Finance, Document Hub, Entity Dashboards, Notifications. Full detail: [feature plan](../01-product/feature-plan.md).

## Principles

- Invite only.
- Nothing is lost: soft delete, edit history, audit log.
- Least access: people see only what their level and projects allow.
- Free to run: everything fits Cloudflare's free plan ([decision 0001](../17-decisions/0001-tech-stack.md)).

## Glossary

| Term | Meaning |
| --- | --- |
| Role | A person's designation and badge colour, for example Researcher. One per person. |
| Permission level | What a person can do: Member, Admin or Superadmin. Separate from role. |
| Lead, Overseer | Project roles. Same powers inside the project; one Overseer, one or more Leads. |
| Log week | Sunday to Thursday, Asia/Dhaka. Due by the end of Thursday. |
| Fund | Any source of money: grant, investment, client payment or internal money. |
| Budget head | An approved spending category inside a fund, for example travel. |
| Poisha | 1/100 of a taka. All money is stored in poisha. |
| Clear Clutter | Personal chat setting that hides GIFs, stickers, sound effects and emoji-only messages. |
