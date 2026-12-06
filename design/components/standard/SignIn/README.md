# SignIn

Invite-only sign-in: email and password, then the second step for 2FA accounts.

## Look

White rounded card on the plain background with the Big-Matrix Ops mark, a short title, fields with icons, a show-password button, Caps Lock warning, remember-this-device, and a security note in the footer.

On the sign-in page the card sits in the Big-Matrix Ops stage (`bb-opsstage`, styled in apps/web/src/styles/component-overrides.css): a readout bar with the person's own time (large), date, place and UTC offset from the device's time zone, and connection status, the title "Big-Matrix Operations" large on the left over a numbered list (developed by, the three areas as chips, and the two company logos), the card on the right, columns of falling data glyphs (binary, Bangla digits, hex) over slow drifting glows, and a seamless looping ticker of module names along the bottom. The second step (/sign-in/verify) uses the same stage: its card shows the account as a chip and switches between App, Email and Recovery with a segmented control instead of text links. Below 1024px the card comes first and the name follows. The logos sit on light plates and link to the company sites in a new tab. All motion stops with reduced motion.

## UX rules

- No sign-up link: accounts are invite-only. Offer "Forgot password?" instead.
- Show password is a button inside the field; Caps Lock on shows a warning under it.
- Errors never say which part was wrong ("Email or password is not right") and show tries left before a pause.
- The second step offers the authenticator first, then email, then a recovery code.
- "Remember this device for 30 days" skips 2FA on trusted devices; sessions are listed in the profile.

## Accessibility

- Fields use `autocomplete` (`email`, `current-password`, `one-time-code`); errors are announced; the submit button stays enabled.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: A 28px radius glass card over a transparent grid background; the brand sits top left; links and Back keep a 24px target.
- Styled by: `packages/design-system/themes/standard/v4/overlays.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: 44px below 1440 wide for buttons, links, the segmented control and the checkbox row; 24px at 1440 and above.
- The preview loads the v4 CSS, so it shows this look.
