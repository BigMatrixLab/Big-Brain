# Modal

Overlay panel for decisions that block the flow: confirmations, the 2FA reminder, the missing Log Book notice.

Opens with corner brackets drawing in (220ms) and plays the **Open** sound; the screen behind dims with `overlay`. Focus moves into the modal and returns when it closes. Escape closes it unless the action is required. `bb-modal--alert` frames it in red for destructive confirmations.

## Content
Title says what happens. Body explains consequences in one or two sentences. Buttons: Secondary to back out, then the primary or danger action on the right.
