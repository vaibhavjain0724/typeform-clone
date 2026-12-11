

## 0. Read this first

A form that shows exactly **one question per screen**. The question sits in the vertical centre of the viewport in large type. The person answers (mostly with the keyboard, or by tapping on mobile), presses **Enter**, and the next question slides in. There is a welcome screen first, an ending screen last, a thin progress bar on top and two small arrow buttons bottom-right.

**Five rules that override everything else**

1. Never render a list of questions. One question is mounted and visible at a time.
2. Every colour comes from the theme (section 3). No hard-coded colours inside components.
3. Every action must be possible with the keyboard alone.
4. Enter *commits* (validates and advances). Tab / arrows only *move* (no validation).
5. If this spec and your taste disagree, this spec wins. Log any deviation in a `DECISIONS.md`.

**Confidence legend** (used in tables below)

| Tag | Meaning |
| --- | --- |
| **Sourced** | Taken from the product's public documentation or API reference. Treat as fact. |
| **Spec** | A build value chosen by design to match the observed layout. Use exactly. |
| **Verify** | Behaviour from observation or memory. Build it, then compare against a live reference form and report differences. |

**Honest limit.** The original product's CSS is proprietary and minified, so true pixel-for-pixel copying is not possible from public material. **Spec** values are calibrated to match its look and feel. When the build is finished, place it side by side with a reference form at 1440px and 390px widths and adjust within ±2px; record each change.

**Branding.** Recreate the *design system*, not the brand. Do not use the original name, logo, wordmark or any of its images. The bottom-left/right "Powered by" slot should say your own product name or be hidden.

## 1. Screen anatomy

```
┌────────────────────────────────────────────────────┐
│▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ ← A. Progress bar (fixed, top, 4px)
│                                                    │
│            2 →  What's your name? *                │ ← B. Index + arrow, title, required star
│                 Optional description text          │ ← C. Description
│                 ______________________________   │ ← D. Input (underline style)
│                 Type your answer here…             │
│                                                    │
│                 [ OK ✓ ]   press Enter ↵           │ ← E. Confirm button + key hint
│                                                    │
│                              Powered by [▲][▼]     │ ← F. Footer (fixed, bottom-right)
└────────────────────────────────────────────────────┘
```

Layers (z-index): background 0 · media 1 · content 2 · progress bar and footer 10 · error toast 20.

## 2. Stack and file structure

React 18 + TypeScript + plain CSS with custom properties (CSS Modules fine). No UI kit, no form library, no animation library (CSS transitions are enough).

```
src/
  FormPlayer.tsx            // owns state, keyboard, swipe
  state/formReducer.ts
  screens/WelcomeScreen.tsx  QuestionScreen.tsx  EndingScreen.tsx
  fields/ShortText.tsx LongText.tsx Email.tsx Choice.tsx YesNo.tsx
         Rating.tsx Dropdown.tsx Statement.tsx
  chrome/ProgressBar.tsx NavArrows.tsx OkButton.tsx
  theme/tokens.css applyTheme.ts
  hooks/useKeyboard.ts useSwipe.ts useReducedMotion.ts
```

## 3. Design tokens (theme)

### 3.1 Theme object — **Sourced**

```ts
interface Theme {
  colors: { question: string; answer: string; button: string; background: string; buttonText: string };
  font: string;                                   // any web font; always add a fallback stack
  fields:  { alignment: 'left' | 'center'; fontSize: 'small' | 'medium' | 'large' };
  screens: { alignment: 'left' | 'center'; fontSize: 'small' | 'medium' | 'large' }; // welcome + ending
  roundedCorners: 'none' | 'small' | 'large';
  hasTransparentButton: boolean;                  // true → button is outlined, not filled
  background?: { href?: string; layout: 'fullscreen' | 'repeat' | 'no-repeat'; brightness: number }; // -1 … 1
}
```

### 3.2 Defaults — **Sourced**

| Token | Default |
| --- | --- |
| colors.question | `#3D3D3D` |
| colors.answer | `#4FB0AE` |
| colors.button | `#4FB0AE` |
| colors.background | `#FFFFFF` |
| colors.buttonText | `#FFFFFF` (**Spec**) |
| font | Source Sans Pro (fallback `system-ui, sans-serif`) |
| fields | `left` / `medium` |
| screens | `center` / `small` |
| roundedCorners | `small` |
| background.layout / brightness | `fullscreen` / `0` |

Note: white text on `#4FB0AE` is only \~2.6:1 contrast, which fails WCAG AA. Keep the default for fidelity, but ship a dev-time warning when `contrast(buttonText, button) < 4.5`.

### 3.3 Scales — **Spec** (desktop ≥ 768px / mobile)

| fontSize | Question title | Description | Input text | Choice label |
| --- | --- | --- | --- | --- |
| small | 20 / 18 | 16 / 14 | 24 / 20 | 18 / 16 |
| medium | 24 / 20 | 16 / 15 | 30 / 24 | 20 / 18 |
| large | 28 / 22 | 18 / 16 | 36 / 28 | 22 / 20 |

The 24px desktop and 16–20px mobile question sizes are **Sourced** from the original designers; the rest follow the same ratio. Line-height 1.3 for titles, 1.5 for descriptions. Weights: title 400, button 700 (**Sourced**: button text defaults to bold), choice label 400, index number 700.

| roundedCorners | Radius |
| --- | --- |
| none | 0 |
| small | 4px |
| large | 12px |

Spacing scale: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64.

### 3.4 CSS variables (copy exactly)

```css
:root {
  --q: #3D3D3D;  --a: #4FB0AE;  --btn: #4FB0AE;  --btn-text: #FFFFFF;  --bg: #FFFFFF;
  --radius: 4px;
  --font: 'Source Sans Pro', system-ui, sans-serif;
  --error: #C0392B;                       /* fixed, never themed */
  /* derived — all choice/input styling is built from these */
  --a-08: color-mix(in srgb, var(--a) 8%,  transparent);
  --a-20: color-mix(in srgb, var(--a) 20%, transparent);
  --a-30: color-mix(in srgb, var(--a) 30%, transparent);
  --a-60: color-mix(in srgb, var(--a) 60%, transparent);
  --q-60: color-mix(in srgb, var(--q) 60%, transparent);
  --ease: cubic-bezier(.4, 0, .2, 1);
}
```

`applyTheme(theme)` writes these onto `document.documentElement.style`. Nothing else may set colours.

### 3.5 Background image brightness — **Sourced** (range) / **Spec** (method)

Render the image as `background-size: cover` (`fullscreen`) or tiled / single (`repeat` / `no-repeat`). Apply `brightness` as an overlay: below 0 → black at alpha `abs(b)`; above 0 → white at alpha `b`. Text colours do not change automatically.

## 4. Layout

**Stage:** `position: fixed; inset: 0; display: flex; align-items: center; overflow: hidden; background: var(--bg)`. Use `100dvh`, never `100vh` (mobile browser bars).

**Content column:** `width: 100%; max-width: 720px; margin-inline: auto; padding: 0 24px` (mobile padding 20px). `fields.alignment = center` → `text-align: center` and choices centred; `left` → left-aligned inside the same centred column. Welcome and ending screens use `theme.screens.alignment` instead.

### 4.1 Media layouts — **Sourced** names, **Spec** geometry

Every question, welcome screen and ending screen may carry one image/video plus a layout `{ type, placement }`. A separate override may apply on large (desktop) screens; mobile uses the base value.

| type | Desktop geometry | Mobile (< 768px) |
| --- | --- | --- |
| `stack` | Media above the title, inside the column, `max-height: 35vh`, `object-fit: contain`, radius var(--radius), 24px gap below | Same |
| `split` | Two equal columns. Media fills its half edge to edge (`object-fit: cover`). Content is vertically centred in the other half. `placement` left/right chooses the media side | Collapses to `stack` |
| `wallpaper` | Media is the full-bleed background of that screen behind the content | Same |
| `float` | Media is a 40%-width card (radius 8px) beside the content, vertically centred. `placement` chooses side | Collapses to `stack` |

## 5. Question screen specs — **Spec**

| Part | Spec |
| --- | --- |
| Index + arrow | `{n} →` in `--a`, 700, same size as the title minus 4px. Sits inline before the title with a 12px gap; on ≥ 1024px it hangs in the left gutter (`margin-left: -56px; width: 44px; text-align: right`). Arrow is a 12px SVG chevron-right |
| Title | `--q`, scale in 3.3, `margin: 0 0 8px`. Required questions get `  * ` in `--a` |
| Description | `--q-60`, scale in 3.3, `margin: 0 0 24px` |
| Gap title → control | 24px when no description, otherwise as above |
| Control → OK button | 32px |
| OK button | `height: 40px; padding: 0 16px; border-radius: var(--radius); background: var(--btn); color: var(--btn-text); font: 700 20px var(--font)`. Label "OK" followed by a 14px check icon with 6px gap. `hasTransparentButton` → `background: transparent; border: 2px solid var(--btn); color: var(--btn)` |
| OK hover / active | Hover: `filter: brightness(1.1)`. Active: `transform: scale(.98)`. Focus-visible: 2px outline `--q`, 2px offset |
| Key hint | Immediately right of OK, 12px gap: `press **Enter** ↵`, 14px, `--q-60`. **Hidden on touch devices** (`@media (hover: none)`) |
| Error | Appears under the control, 12px gap: ⚠ icon + text, 14px, `--error`, fade-in 150ms. Clears on next keystroke |

## 6. Field components

### 6.1 Short text, email, number, website

- `<input>` with `background: transparent; border: 0; border-bottom: 1px solid var(--a-30); border-radius: 0; padding: 4px 0 8px; width: 100%; color: var(--a); font-size: input size`.
- Focus: `box-shadow: 0 1px 0 0 var(--a); border-bottom-color: var(--a)` (no layout jump). Outline removed here only because the underline is a visible focus indicator.
- Placeholder: `--a-30`, text **Sourced** `Type your answer here…`. Caret colour `--a`.
- `type`/`inputmode`: email → `type=email inputmode=email`; number → `inputmode=numeric` (positive integers, max 15 digits — **Sourced**).
- Autofocus when the question becomes active, but only after the slide transition ends (otherwise the browser scrolls the page).

### 6.2 Long text

- `<textarea rows=1>` styled like 6.1, auto-grows to a max of 40vh then scrolls.
- Enter commits; **Shift+Enter** inserts a newline (**Sourced**). Show a hint under it: `Shift ↵ to make a line break` (14px, `--q-60`) while focused.

### 6.3 Multiple choice (single and multi) — the signature component

Markup: `role="radiogroup"` (single) or `role="group"` (multi); each choice is a `<button role="radio"|"checkbox" aria-checked>`.

```
┌──────────────────────────┐
│ [A]  Cat                 │   ← unselected
└──────────────────────────┘
┌──────────────────────────┐
│ [✓]  Dog                 │   ← selected
└──────────────────────────┘
```

| State | Style |
| --- | --- |
| Base | `display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 6px 12px; margin-bottom: 8px; min-width: 240px; max-width: 100%; background: var(--a-08); border: 1px solid var(--a-60); border-radius: var(--radius); color: var(--a); font-size: choice size; cursor: pointer; text-align: left` |
| Letter badge | 24×24 box, `border: 1px solid var(--a-60); border-radius: calc(var(--radius) / 2 + 1px)`, 12px 700 letter centred |
| Hover | background `--a-20` |
| Selected | `border: 2px solid var(--a)` (compensate padding by 1px), background `--a-20`; badge becomes solid `--a` with the page background colour as a ✓ glyph |
| Focus-visible | 2px outline `--q`, 2px offset |
| Transition | `background, border-color 120ms var(--ease)`; a quick 100ms scale 1 → 1.02 → 1 pulse on select |

Whole rectangle is the click target. There is deliberately no radio circle or checkbox square: the original designers removed them because tiny targets feel like a traditional form.

Rules:

- Letters A, B, C… are assigned in display order (**Sourced**). Pressing the letter selects that choice (see 8.2).
- Multi-select shows a hint above the list: `Choose as many as you like` (**Sourced**). Multi-select **requires** the OK button / Enter to continue.
- Optional "Other": last row, same style, label `Other`. When selected it turns into a text input inside the row; letter shortcuts are disabled while that input has focus.
- Option to hide letters (**Sourced**): when hidden, letter shortcuts are disabled but Tab, arrow keys and Space must still work.
- Picture choice: same states, but the choice is a card (image on top, `object-fit: cover`, 4:3, label below with badge), laid out in a responsive grid `repeat(auto-fill, minmax(160px, 1fr))`, gap 12px.

### 6.4 Yes / No

A two-choice single-select. Labels `Yes` (key **Y**, badge shows `Y`) and `No` (key **N**, badge shows `N`) — **Sourced**. Same styling as 6.3, laid out in a row on desktop (gap 12px).

### 6.5 Rating / opinion scale

Row of equal square buttons (48×48 desktop, 40×40 mobile, gap 8px), same base/hover/selected styling as 6.3 with the number centred. Keys 1–9 select that number and **0 selects 10** (**Sourced**). Show low/high end labels (14px, `--q-60`) under the first and last button. Single select.

### 6.6 Dropdown

A search-as-you-type combobox: input styled as 6.1 with placeholder `Type or select an option` (touch devices: `Tap to select`), list below (max-height 240px, scroll) using choice styling without badges. Empty result text: `No suggestions found` (**Sourced**). ARIA: `role=combobox`, `aria-expanded`, `aria-activedescendant`.

### 6.7 Statement

Title + description + button only (no control). Button label defaults to `Continue`. Never counts toward answered questions.

### 6.8 Welcome screen

Title (screens scale), description, **Start** button (label up to 24 characters — **Sourced**) with the same key hint as the OK button. Enter starts. No progress bar yet.

### 6.9 Ending screen

Title, description, optional button/link. No OK button, no key hint. Progress bar at 100%. The up arrow remains; the down arrow is disabled.

## 7. Chrome

### 7.1 Progress bar — **Sourced** (a horizontal line at the top, filling as the person advances)

`position: fixed; top: 0; left: 0; right: 0; height: 4px; background: var(--a-20)`. Fill: `background: var(--btn); width: {answered / total * 100}%; transition: width 400ms var(--ease)`. Hidden on the welcome screen. If branching logic exists, the bar may legitimately move backwards (**Sourced** behaviour).

### 7.2 Navigation arrows — **Sourced** (bottom-right, up and down)

`position: fixed; right: 24px; bottom: 24px; display: flex; gap: 1px`. Two 32×32 buttons with chevron-up / chevron-down icons, `background: var(--btn); color: var(--btn-text)`; the first has radius `var(--radius) 0 0 var(--radius)`, the second the opposite. Up disabled (opacity .4) on question 1. Down disabled on the last screen. Labels: `aria-label="Previous question"` / `"Next question"`. Settings flag `showNavArrows`; when hidden, navigation must remain available to screen readers.

Because up/down arrows are not an obvious "back/forward" metaphor to everyone, keep the `title` tooltips set.

## 8. Interaction and state

### 8.1 State machine

```ts
type Status = 'welcome' | 'question' | 'submitting' | 'ending';
interface State {
  status: Status;
  index: number;                       // active question
  dir: 1 | -1;                         // last move direction (drives animation)
  answers: Record<string, unknown>;
  errors: Record<string, string>;
}
type Action =
  | { t: 'START' }
  | { t: 'ANSWER'; ref: string; value: unknown }
  | { t: 'COMMIT' }                    // Enter / OK: validate, then advance
  | { t: 'GO'; to: number }            // Tab / arrows / nav buttons: no validation
  | { t: 'SUBMIT_DONE' };
```

`COMMIT` flow: run validators for the active field → if invalid, set `errors[ref]`, shake the control (see 9), stop → if valid, clear the error and move to `index + 1` → if it was the last question, set `status = 'submitting'`, call `onSubmit(answers)`, then `'ending'`. On the last question the OK button label becomes `Submit` (**Sourced** key `label.button.submit`).

### 8.2 Keyboard map — **Sourced** unless noted

| Key | Where | Action |
| --- | --- | --- |
| Enter | Anywhere except long text with Shift | Validate and advance (**COMMIT**) |
| Shift + Enter | Long text | Newline |
| Tab, ↓ | Question screen | Next question, **no validation** |
| Shift + Tab, ↑ | Question screen | Previous question |
| A–Z | Choice question, focus not in a text input | Select the choice with that letter |
| Y / N | Yes/No | Select Yes / No |
| 1–9, 0 | Rating | Select 1–9, 0 = 10 |
| Space | Focused choice | Toggle / select it |
| ← → | Within a radiogroup / rating row | Move focus between options (**Verify**) |

Attach one `keydown` listener on `window` in `useKeyboard`. Ignore events when `e.isComposing`, when a modifier (Ctrl/Meta/Alt) is held, or when focus is in a text input and the key is a letter/number.

### 8.3 Auto-advance — **Verify**

- Single-select choice, Yes/No and rating: advance **350ms** after selection so the person sees the selected state, unless they press a different option within that window (then reset the timer).
- Multi-select and all text fields: never auto-advance; need Enter / OK.

### 8.4 Validation — **Spec**

Required → non-empty (arrays: length ≥ 1). Email → basic RFC-ish regex. URL → must parse with `new URL`. Number → integer, 0–15 digits, optional min/max. Messages in section 12. Validators run only on COMMIT and on the final submit; Tab/arrow navigation never validates (**Sourced**).

### 8.5 Focus management

After each transition ends, move focus to the first interactive control of the new question (the input, or the first choice). On the ending screen focus the title (`tabindex=-1`).

## 9. Animation — **Spec** (calibrate by eye)

- Only the active question is mounted (plus the outgoing one during the transition). The original designers tried opening/closing animations and abandoned them as jarring, so **do not** use accordions, flips or zooms.
- Moving forward: outgoing `translateY(0 → -48px)` + opacity `1 → 0`; incoming `translateY(48px → 0)` + opacity `0 → 1`. Moving back: mirror the directions. Duration **450ms**, `var(--ease)`; incoming starts \~80ms after outgoing begins.
- Error: horizontal shake on the control, `translateX` ±6px, 3 cycles, 300ms.
- Progress bar: 400ms width transition. Choice pulse: 100ms.
- `prefers-reduced-motion: reduce` → replace slides with a 150ms opacity cross-fade, remove shake and pulse.
- Lock input during the transition (`isAnimating` ref) so a double Enter cannot skip a question.
- Optional (level 3 only): historically the product showed the previous/next questions faintly above/below the active one on desktop. Current builds do not need it; leave it off unless asked.

## 10. Responsive behaviour

| Aspect | ≥ 768px | < 768px |
| --- | --- | --- |
| Title / input sizes | Scale 3.3 desktop column | Scale 3.3 mobile column |
| Padding | 24px | 20px |
| Key hints ("press Enter") | Shown | Hidden (`hover: none`) |
| Choice width | `min-width: 240px` | `width: 100%` |
| Rating buttons | 48px | 40px, row may wrap |
| Media layouts | As section 4.1 | `split` and `float` collapse to `stack` |
| Navigation | Keyboard, arrows, wheel (**Verify**) | Swipe up = next, swipe down = previous (`useSwipe`, threshold 50px, ignore if started inside a scrollable list or textarea) |
| Viewport | — | Use `dvh`; keep the active input visible above the keyboard with `scrollIntoView({ block: 'center' })` on focus |

The original product ships different render paths to desktop and mobile so that phones mount a single question and use less memory. You do the same by mounting only the active question everywhere.

## 11. Accessibility — must-pass

1. Each question is a `<section aria-labelledby="title-id">`; the title is an `<h1>`-level heading (one per screen).
2. Single-select: `role=radiogroup`; instruct with visually hidden text `Choose one. Use Tab and arrow keys to move between options.` (**Sourced** pattern). Multi-select: `role=group` plus hidden `Choose as many as you like`.
3. Errors use `role="alert"`; the input gets `aria-invalid="true"` and `aria-describedby` pointing at the message.
4. Announce position through a polite live region: `Question 3 of 12`.
5. Letter hints are `aria-hidden`; the option's accessible name is its label only.
6. All colour pairs ≥ 4.5:1 for body text (see the warning in 3.2); 3:1 for borders and focus rings.
7. Visible focus ring on every interactive element.
8. Nav arrows stay in the DOM and reachable even when visually hidden.
9. Works with 200% browser zoom without horizontal scroll.

## 12. System copy

Key names follow the original message API (**Sourced**). Default strings marked ✓ are confirmed in public docs; the rest are **Verify**.

| Key | Default text | Max length |
| --- | --- | --- |
| label.button.ok | `OK` | 100 |
| label.button.submit | `Submit` | 100 |
| label.buttonHint.default | `press Enter ↵` | 28 |
| label.hint.key | letter-shortcut hint (e.g. `Key` tooltip on badges) | 100 |
| block.shortText.placeholder | `Type your answer here…` ✓ | 100 |
| block.longtext.hint | `Shift ↵ to make a line break` | 128 |
| block.multipleChoice.hint | `Choose as many as you like` ✓ | 45 |
| block.multipleChoice.other | `Other` | 100 |
| block.dropdown.placeholder | `Type or select an option` | 100 |
| block.dropdown.placeholderTouch | `Tap to select` | 100 |
| block.dropdown.hint | `No suggestions found` ✓ | 64 |
| label.error.mustEnter | `Please fill this in` | — |
| label.error.mustSelect | `Oops! Please make a selection` | — |
| label.error.emailAddress | `Hmm… that email address looks off` | — |
| label.error.url | `Hmm… that URL looks off` | 64 |
| label.error.incompleteForm | `Some answers are missing` | 42 |
| label.error.server | `Something went wrong. Please try again` | 128 |
| label.warning.success | `Submitted successfully` | 128 |

Implement every string through a single `messages` object passed to `<FormPlayer>`, so they can be overridden or translated. Messages support `*bold*` and `_italic_`; never allow raw HTML.

## 13. Input data shape

The player is driven by one JSON definition (shape mirrors the original's public form schema).

```ts
type FieldType = 'short_text' | 'long_text' | 'email' | 'number' | 'website' | 'multiple_choice'
  | 'picture_choice' | 'yes_no' | 'opinion_scale' | 'rating' | 'dropdown' | 'statement' | 'legal';

interface Layout { type: 'stack' | 'split' | 'wallpaper' | 'float'; placement?: 'left' | 'right'; }
interface Attachment { href: string; alt?: string; layout?: Layout; large?: Layout; }

interface Field {
  ref: string; type: FieldType; title: string;
  properties?: { description?: string; allow_multiple_selection?: boolean; allow_other_choice?: boolean;
                 choices?: { ref: string; label: string; attachment?: Attachment }[]; steps?: number };
  validations?: { required?: boolean; max_length?: number };
  attachment?: Attachment;
}
interface Screen { ref: string; title: string; attachment?: Attachment;
  properties?: { description?: string; show_button?: boolean; button_text?: string }; }

interface FormDefinition { title: string; theme?: Theme; settings?: { showProgressBar?: boolean; showNavArrows?: boolean; showLetters?: boolean };
  welcome_screens?: Screen[]; fields: Field[]; thankyou_screens: Screen[]; }
```

Recall: titles may contain `@ref` tokens that are replaced by the earlier answer's value at render time (e.g. `Nice to meet you, @q1!`). Escape the value before inserting.

## 14. Build order

1. Tokens + `applyTheme` + stage and column. Render one hard-coded question. **Check:** looks right at 1440 and 390 wide.
2. Short text field + OK button + key hint. **Check:** Enter advances, hint hidden on touch.
3. Reducer, `COMMIT`, `GO`, validation, error UI. **Check:** Tab never shows errors.
4. Slide transition with `isAnimating` lock. **Check:** hammering Enter never skips a question.
5. Choice (single, multi, other), Yes/No, Rating, with letter/number keys. **Check:** typing in "Other" never triggers shortcuts.
6. Progress bar, nav arrows, welcome and ending screens.
7. Long text, email, number, dropdown, statement.
8. Media layouts (stack → wallpaper → split → float).
9. Mobile swipe, `dvh`, keyboard-safe scrolling.
10. Accessibility pass, reduced-motion pass, side-by-side calibration, write `DECISIONS.md`.

## 15. Acceptance checklist

- [ ] Only one question visible; DOM contains at most two (during transition).
- [ ] Enter validates + advances; Tab/↓ advances without errors; Shift+Tab/↑ goes back.
- [ ] Shift+Enter makes a newline in long text and does not advance.
- [ ] Letter keys select choices; disabled while typing in a text input or "Other".
- [ ] Y/N and 1–9/0 shortcuts work.
- [ ] Multi-select cannot advance with zero selections when required.
- [ ] Last question's button says Submit; ending screen shows 100% progress.
- [ ] Theme change (all four colours, radius, font, alignment, size) updates everything with no component edits.
- [ ] `hasTransparentButton` and background brightness work.
- [ ] Layouts: stack, split (L/R), wallpaper, float (L/R) on desktop; split/float collapse on mobile.
- [ ] 390px: no horizontal scroll, swipe works, active input never hidden behind the keyboard.
- [ ] Reduced motion honoured; screen-reader announces position and errors.
- [ ] Lighthouse accessibility ≥ 95; no console errors.

## 16. Common pitfalls

- Using `100vh` on mobile: content jumps when the address bar hides. Use `100dvh`.
- Autofocusing during the transition: the browser scrolls the stage and breaks the animation.
- Letting letter shortcuts fire inside inputs: people cannot type their own name.
- Validating on Tab: the original deliberately keeps Tab non-committal.
- Hard-coding the "press Enter" hint on phones: it is noise there.
- Styling the choice with a radio/checkbox: the whole rectangle is the control.
- Hard-coding the error colour into the theme: it stays fixed regardless of theme.
- Copying the original brand assets or name: not allowed.

## Appendix — evidence base (for the reviewing lead)

Sources used: the original designers' write-up of the interaction model (one question per screen, 24px desktop / 16–20px mobile type, key-per-choice, Enter vs Tab semantics, glass choice panels, mobile slide navigation, Shift+Enter line breaks); the public theme API (colour keys, defaults, fonts, corner and alignment options, background brightness); the public form schema (layout types stack, split, wallpaper, float with left/right placement; welcome and ending screen properties); the public custom-messages reference (message keys and length limits); and help-centre pages on the progress bar, navigation arrows, letters on answers, themes and keyboard behaviour. Anything not found there is tagged **Spec** or **Verify** above.
