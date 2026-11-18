# Sound

FUI sound effects are part of the experience: short, synthetic and from one family, so the interface sounds like one machine. They are generated live with the browser's Web Audio API, so there are no audio files to host. Try them in the **SoundKit** component.

| Sound | Plays when | Character | Default |
| --- | --- | --- | --- |
| Boot | The boot sequence runs | Rising sweep ending in a two-note chime, 1.5s | On |
| Click | A button is pressed | Short soft tick | On |
| Navigate | Changing page or module | Quick rising blip | On |
| Open | A modal, drawer or menu opens | Two-tone rise | On |
| Close | It closes | Two-tone fall | On |
| Success | Saved, log submitted, expense paid, document issued | Bright two-note chirp | On |
| Error | Validation error or permission denied | Low double buzz | On |
| Notification | Toast, mention, new DM | Two-note ping | On |
| Message sent | Sending a chat message | Rising transmit blip | On |
| Alert | Missing Log Book modal, overspend warning | Falling warning tone | On |
| Pick up and Drop | Dragging cards | Tick on pick up, soft thud on drop | On |
| Hover | Pointer over nav items and buttons | Very faint tick | Off |
| Typing | Keys in chat and forms | Quiet data ticks | Off |

## Rules

- Every sound is under 300ms except Boot, mixed to the same quiet level. Default master volume 40%.
- The StatusBar has a mute button; Settings has master volume and a switch per sound.
- Silent during the person's quiet hours and while the tab is in the background.
- Browsers allow sound only after a click, so Boot plays right after the Sign in button is pressed.
- Sound is never the only signal; everything it marks is also visible.
- These are interface sounds. Chat sound effects that people send each other are a separate feature and only play when tapped.
