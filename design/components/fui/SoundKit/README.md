# SoundKit

The interface sound set, generated live with the Web Audio API: press each button to hear it.

All sounds come from one synth family, are under 300ms except Boot, and share one quiet loudness. On by default except Hover and Typing. Muted during quiet hours and when the tab is hidden. Sound is never the only signal. Chat sound effects that people send are a separate feature.

## Recipes
Each sound is an oscillator (sine, triangle or square) with a short attack and exponential decay, optionally gliding in pitch. See the preview source for exact frequencies and durations; `apps/web` reuses the same table.
