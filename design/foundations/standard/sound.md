# Sound

Standard is silent by default. People who want feedback can turn on a soft set of four sounds in Settings. They are gentle sine tones, quieter than FUI's, generated with the Web Audio API. Try them in the **SoundKit** component.

| Sound | Plays when | Character |
| --- | --- | --- |
| Success | Saved, log submitted, expense paid | Two soft rising notes |
| Notification | Mention, DM, toast | Two gentle notes |
| Message sent | Sending a chat message | Short soft rise |
| Error | Validation error or permission denied | Low soft falling note |

Muted during quiet hours and when the tab is in the background. Sound is never the only signal. Chat sound effects that people send each other are a separate feature and only play when tapped.
