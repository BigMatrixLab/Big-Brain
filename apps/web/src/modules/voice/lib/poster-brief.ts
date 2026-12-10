/** The canvas a custom waiting-room poster is drawn on. Everything is measured in these pixels. */
export const POSTER_WIDTH = 1600;
export const POSTER_HEIGHT = 900;
/** The bottom band that must stay empty: Big Brain puts the countdown there. */
export const POSTER_BLANK_FROM = 612;
export const POSTER_SAFE_MARGIN = 80;
export const POSTER_MAX_KB = 400;

/**
 * The instructions a person pastes into an AI chat to get a poster file. It fills in the meeting's title and time,
 * and says exactly where to leave space, because the app draws the countdown on top.
 */
export function posterBrief({ title, when }: { title: string; when: string }): string {
  const blankHeight = POSTER_HEIGHT - POSTER_BLANK_FROM;
  return `Make me a poster for an online team meeting, as ONE self-contained HTML file. Reply with only the HTML code in a single code block.

Meeting title: ${title}
When: ${when}
Mood and colours: [describe the look you want, for example "calm, dark blue, gold accents, professional"]
Extra words to show: [optional, for example a tagline or the agenda in 3 short points]

Design direction (make it look current and designed, not a flat colour block)
- Pick ONE trendy style and commit to it, for example: editorial poster with huge condensed headline type; soft mesh-gradient background with a grain texture; glassmorphism cards over blurred colour blobs; bold duotone with a big geometric shape; or a clean bento grid of rounded tiles.
- Use real visual structure: layered shapes, large oversized type for the title (150 px or more), a clear size contrast between the title and the small text, asymmetric balance, generous empty space.
- Add depth with layers: blurred gradient orbs, soft shadows, thin 1 px lines, a subtle noise or grid pattern made with CSS or inline SVG.
- Use at most 3 colours plus white or black. One strong accent colour. Check the contrast of every word.
- Add small details that feel designed: a thin rule, a tiny label above the title in spaced capitals, rounded corners, a simple inline SVG shape or icon.
- Avoid clip art, stock-photo looks, rainbow gradients and busy backgrounds.

Canvas
- Exactly ${POSTER_WIDTH} px wide and ${POSTER_HEIGHT} px tall (16:9). Set html and body to margin 0, width ${POSTER_WIDTH}px, height ${POSTER_HEIGHT}px, overflow hidden.
- Keep every word and logo at least ${POSTER_SAFE_MARGIN} px from the left, right and top edges.

Leave this space empty
- The bottom ${blankHeight} px (from y = ${POSTER_BLANK_FROM} down to y = ${POSTER_HEIGHT}) must hold NO text, logos or important artwork. Use only a plain or softly fading background there. A countdown timer is placed over it.
- Put the meeting title, the date and time and any other words in the top ${POSTER_BLANK_FROM} px.
- Do not draw a countdown, clock, buttons or a list of people. Those are added for you.

Rules for the file
- One HTML file with all styling in a <style> tag. No JavaScript at all.
- No links to anything outside the file: no web fonts, no external images, no CDN. Use system fonts (Arial, Helvetica, Georgia, sans-serif), CSS gradients, inline SVG, or images as base64 data URIs.
- Keep the whole file under ${POSTER_MAX_KB} KB. Keep any embedded image small.
- Text must be easy to read: at least 32 px for body words, strong contrast with the background.
- Do not use em dashes. Write short, plain sentences.

Start the file like this and fill it in:
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: ${POSTER_WIDTH}px; height: ${POSTER_HEIGHT}px; overflow: hidden; }
  /* your design here; nothing important below y = ${POSTER_BLANK_FROM}px */
</style>
</head>
<body>
  <!-- your poster here -->
</body>
</html>`;
}
