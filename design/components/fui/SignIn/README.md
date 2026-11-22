# SignIn

The sign-in panel: centred on the grid with scanlines, a chamfered signal frame, email and password, then the 2FA code step.

On the sign-in page the card sits in the Big-Matrix Ops stage (`bb-opsstage`, styled in apps/web/src/styles/component-overrides.css): a readout bar with the person's own time (large), date, place and UTC offset from the device's time zone, and connection status, the title "Big-Matrix Operations" large on the left over a numbered list (developed by, the three areas as chips, and the two company logos), the card on the right, columns of falling data glyphs (binary, Bangla digits, hex) over slow drifting glows, and a seamless looping ticker of module names along the bottom. The second step (/sign-in/verify) uses the same stage: its card shows the account as a chip and switches between App, Email and Recovery with a segmented control instead of text links. Below 1024px the card comes first and the name follows. The logos sit on light plates and link to the company sites in a new tab. All motion stops with reduced motion.

The boot sequence plays after the first successful sign-in of the day, with the **Boot** sound (allowed because the person just clicked).
