# NotificationFeed

The notification list: grouped by day, each with a type icon, the event in one line, and inline actions where useful.

## Look

Rounded rows with a round tinted icon per type (mention, approval, deadline, document). Unread rows are bold with an amber dot. Approvals can be handled inline. Header has Mark all read and a settings shortcut.

## UX rules

- Write the event as a sentence with the actor first ("Nadia mentioned you in #lab-general").
- Act in place when the action is simple (Approve, Reply); otherwise open the item.
- Group repeats ("3 new comments on SCR-42").
- Settings for each type are one click away from the feed.

## Accessibility

- The feed is a list; unread state is in text for screen readers.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
