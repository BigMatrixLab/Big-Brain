# RoleBadge

Discord-style identity: the name in the role colour plus a role badge, so colour is never the only cue.

## Look

Name in the role colour, then a pill badge tinted with the role colour. Admins carry a shield icon after the role. Hover the name for a profile card.

Standard v4: A white capsule with a hairline. The word is always ink, so any role colour from the API keeps contrast; the role colour is an 8px dot with a soft halo. Admin and Superadmin keep the shield after the word.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Role colours come from the API per role; never hard-code them.
- Show the badge where role matters (chat, people lists, approvals) and skip it in dense tables.
- The shield means Admin or Superadmin permission and always has the word in the tooltip and screen-reader text.

## Accessibility

- Badge text is real text; the shield has hidden text "Admin".

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
