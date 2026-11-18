# SignIn

Invite-only sign-in: email and password, then the second step for 2FA accounts.

## Look

White rounded card on the plain background with the Big Brain mark, a short title, fields with icons, a show-password button, Caps Lock warning, remember-this-device, and a security note in the footer.

## UX rules

- No sign-up link: accounts are invite-only. Offer "Forgot password?" instead.
- Show password is a button inside the field; Caps Lock on shows a warning under it.
- Errors never say which part was wrong ("Email or password is not right") and show tries left before a pause.
- The second step offers the authenticator first, then email, then a recovery code.
- "Remember this device for 30 days" skips 2FA on trusted devices; sessions are listed in the profile.

## Accessibility

- Fields use `autocomplete` (`email`, `current-password`, `one-time-code`); errors are announced; the submit button stays enabled.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
