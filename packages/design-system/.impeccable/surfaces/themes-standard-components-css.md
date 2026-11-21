---
version: 1
slug: "themes-standard-components-css"
primary_target: "themes/standard/components.css"
related_targets: []
---

# Surface brief: Big Brain app, Standard theme (light and dark)

Scope: every signed-in and public screen of apps/web when `data-theme="standard"`. FUI is out of scope and must render unchanged.
Mode: Operate. Desktop all day, phones for quick checks (PRODUCT.md).
Task: run the work week (Log Book, cards, chat, meetings, approvals, money) with attention spent only on what needs action.
Constraints: shared `bb-` markup with FUI (decision 0010), tokens only, WCAG 2.2 AA, Lucide icons, no em dashes, taka with lakh grouping, Dhaka time.

## Direction contract

THESIS: Standard becomes ink on paper: a monochrome canvas where black means "selected, act here" and colour is spent only on status. It refuses the category default of grey cards with a branded accent on every control, and the old habit of saying an alarm three times.

OWN-WORLD: Cool paper ground (#F1F1EF light, #0C0C0D dark), white panels at 20px radius with a 0.5px hairline and a long soft shadow, near-black ink (#111113) for active pills, primary buttons and one ink card; in dark the ink inverts to paper. Geist for all UI and display, light-weight tabular figures at display size, Geist Mono only for references (SCR-42, EXP-0199). Capsules for every selection: nav item, tabs, segmented controls, filters. Colour only as small status dots with a word.

STORY: Opening Big Brain, the person sees at once the one thing that needs them, in the ink card; everything else is calm, readable and quiet. Red appears only when something is truly wrong, once. Charts are a showpiece (user, "the graph and visualizations will be stunning"): ink series on paper, hairline grids, rounded bars, light large figures, the current point marked, values readable on hover and as a table.

FIRST VIEWPORT: Home at 1440x900: sidebar 248px directly on the paper ground, labels in ink, the active item a black capsule; translucent 64px toolbar; greeting 34px/600 at -0.022em. Row one: the ink card "This week's log" (two thirds width) with the five day capsules, a large light "3/5" figure and a white capsule "Continue your log" as the primary action; beside it the white Approvals panel. Row two: My cards and Meetings as white panels; notifications as a quiet list.

FORM: seed: none (pinned). Pinned by the user's own references, "i like these": pinterest.com/pin/1116189088940679328, /1102748658799784220, /1138425612106281423, /262053272064937373, /983262531166656992 (monochrome grey canvas, white rounded panels, black active pills, one dark card among white ones, large light numerals). Signature move: the ink card, exactly one inverted surface per screen holding that screen's most important figure and action. Motion grammar: state changes 180ms cubic-bezier(.2,.8,.2,1), capsule selection slides 220ms, sheets and modals 280ms cubic-bezier(.32,.72,0,1), reduced motion as opacity only.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
