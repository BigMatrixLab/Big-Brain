# Modal

Overlay panel for decisions that block the flow: confirmations, the 2FA reminder, the missing Log Book notice.

Opens with corner brackets drawing in (220ms) and plays the **Open** sound; the screen behind dims with `overlay`. Focus moves into the modal and returns when it closes. Escape closes it unless the action is required. `bb-modal--alert` frames it in red for destructive confirmations.

A modal with a close button marks the way out in red: the bottom-left bracket is white, the header band right of the title fades from near-black at the title to red at the corner, and the close cross is bold white.

## Content
Title says what happens. Body explains consequences in one or two sentences. Buttons: Secondary to back out, then the primary or danger action on the right.
