# Frame

The app backdrop: the void with its 24px grid, the scanline overlay and corner brackets, as one shell.

Wrap the whole app in `.bb-gridbg.bb-scanlines` and put one `.bb-scan-overlay` inside it. Add `bb-focus-mode` to the root to switch off the ambient layer (scanlines, grid drift, radar sweeps). Reduced-motion settings switch it off too.
