# RoleBadge

Discord-style identity: the name in the role colour plus a role badge, so colour is never the only cue.

## Look

Name in the role colour, then a pill badge tinted with the role colour. Admins carry a shield icon after the role. Hover the name for a profile card.

## UX rules

- Role colours come from the API per role; never hard-code them.
- Show the badge where role matters (chat, people lists, approvals) and skip it in dense tables.
- The shield means Admin or Superadmin permission and always has the word in the tooltip and screen-reader text.

## Accessibility

- Badge text is real text; the shield has hidden text "Admin".

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
