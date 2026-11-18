# StatusBar

The top toolbar: page title, Dhaka time, entity filter, search, and shortcuts to notifications and profile.

## Look

Translucent toolbar with a blur, 52px. Tools on the right are icon buttons with tooltips; the notification bell carries a red count.

## UX rules

- Keep it to the tools people use every day. Everything else goes to the profile menu.
- The entity filter (All, Solutions, Lab) changes every dashboard below it, so it sits here once rather than on each page.
- Show Dhaka time and date because deadlines (Log Book Thursday, Friday reminder) use it.

## Accessibility

- `<header>` landmark. Icon buttons have names; the count is read as "3 unread notifications".

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
