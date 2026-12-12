# Studio accessibility (WCAG 2.2 AA)

What was checked on `<right-label-studio>` (`packages/studio`), the result for
each criterion, what was fixed, and what still needs a person with a screen
reader. Audited December 2026 against the demo (`packages/studio/demo`), both
variants (`panel`, `embedded`) and both themes (dark default, `theme="light"`).

## How to re-run

```sh
pnpm test                                    # unit regressions: src/a11y.test.ts and src/element.test.ts
node packages/studio/scripts/a11y-audit.mjs  # browser audit (axe-core + scripted checks)
```

The browser audit needs Playwright and axe-core. Neither is a dependency of
this repo. Playwright comes from a global install (`require('playwright')`).
axe-core comes from `$AXE_CORE_PATH` (path to `axe.min.js`), `NODE_PATH`, or
`$TMPDIR/rl-axe` (`npm i --prefix "$TMPDIR/rl-axe" axe-core@4`). If either is
missing, the script says so and exits 0. It exits 1 on any failure.

The audit covers four states in both themes, with both studios on one page:

- **default**: the sample theme with a logo and a "Contrast corrected" notice.
- **empty**: no token map, no spec, no logo.
- **warning**: a "Contrast too low" notice is shown.
- **errors**: an invalid hex value, a logo error and a status message.

It then runs the panel and embedded variants alone at 1280×600 (short enough
for the sticky footer to overlap the content) and at 320 px wide.
In the 600 px panel run, axe lists three colour-contrast checks as "needs
review" because the sticky footer overlaps those rows. The same rows pass in
the 1000 px runs.

## Results

✅ passes · 🔧 failed, fixed in this change · ⚠️ passes, with a caveat · ➖ not applicable

| Criterion | Result | Notes |
|---|---|---|
| 1.1.1 Non-text Content | 🔧 | The "current" swatch (the host's colour) had no text alternative. Once a role is set, that swatch is the only place the host colour appears. It is now `role="img"` with the name "Current Primary: #2563EB", or `aria-hidden` when the host has no colour. Logo tiles have alt text: "Current logo", plus the tenant's alt or "Your logo". Decorative SVGs are `aria-hidden`. |
| 1.3.1 Info and Relationships | ✅ | Hex fields use `<label for>`. Sections are labelled regions with `role="heading"` (level 2 in the panel, level 3 when embedded under the "Make it yours" h2). Detection text and errors are linked with `aria-describedby`. |
| 1.3.2 Meaningful Sequence / 2.4.3 Focus Order | ✅ | DOM order matches visual order in both variants, including the embedded variant's reordered Save button. Tab order is recorded by the audit script. |
| 1.3.5 Identify Input Purpose | ➖ | No personal data fields. |
| 1.4.1 Use of Color | ✅ | Notices carry a title and text, not only an icon. The invalid state has text and `aria-invalid`, not only a red border. |
| 1.4.3 Contrast (Minimum) | ✅ | axe found no failures in either theme or any state. |
| 1.4.4 Resize Text | ✅ | No horizontal scroll at 200% (640 CSS px). |
| 1.4.10 Reflow | 🔧 | No horizontal overflow at 320 CSS px in either variant. Detection text such as "14 hard-coded colors" was cut off with an ellipsis when it did not fit; it now wraps (see visual changes). |
| 1.4.11 Non-text Contrast | 🔧 | Hex fields have a 3:1 border (3.64:1 dark, 3.39:1 light). An **empty** colour picker (no host colour, nothing set) showed no fill and only a 1.69:1 (dark) or 1.58:1 (light) outline, so it was practically invisible. In that state its outline now uses the input-border token (3:1). The focus ring is 16:1 or better. |
| 1.4.12 Text Spacing | 🔧 | With the 1.4.12 spacing overrides, the detection line was clipped. Fixed by the same wrapping change. |
| 1.4.13 Content on Hover or Focus | ➖ | No tooltips or popovers. The colour well opens the browser's native picker. |
| 2.1.1 Keyboard | ✅ | Every control can be reached and used with the keyboard. Enter commits a hex value. The colour well opens with Enter or Space. "Replace file" opens the native file dialog. |
| 2.1.2 No Keyboard Trap | ✅ | Shift+Tab leaves the studio. There are no modals. |
| Escape | ✅ | Escape in a hex field puts back the last committed value. The audit checks this in both variants. |
| 2.3.3 Animation from Interactions / reduced motion | ✅ | The only motion is short colour transitions, gated behind `prefers-reduced-motion: no-preference`. Nothing animates under `reduce`. |
| 2.4.6 Headings and Labels | ✅ | |
| 2.4.7 Focus Visible | ✅ | A 2px `:focus-visible` outline with a 2px offset on every control. |
| 2.4.11 Focus Not Obscured (Minimum) | 🔧 | In the panel variant, the sticky footer (Reset/Export/Save) **fully covered** the Accent and Surface rows when tabbing in a 600 px tall window. Controls above the footer now get `scroll-margin-bottom` equal to the footer's measured height (ResizeObserver → `--_footer-space`), so the browser scrolls a focused control clear of it. This is invisible: it changes scroll position only. |
| 2.4.12 / 2.4.13 (AAA, advisory) | ✅ | Nothing is partly obscured after the fix. The focus ring is 2px with at least 3:1 contrast against the backdrop. |
| 2.5.3 Label in Name | ✅ | Visible labels are the start of each accessible name: "Primary" → "Primary color picker", button text = name. |
| 2.5.7 Dragging Movements | ✅ | The native picker's drag area has a single-pointer alternative: the hex field. |
| 2.5.8 Target Size (Minimum) | ✅ | Smallest target is the row "clear" button at 24×24 (with a larger hit area). Buttons are 44 px tall. Pickers and hex fields are 36 px. |
| 3.2.1 / 3.2.2 On Focus / On Input | ✅ | No context changes. Edits only emit `theme-change`. |
| 3.3.1 Error Identification | ✅ | Invalid hex: text error, `aria-invalid`, `aria-describedby`. Logo errors are text. |
| 3.3.2 Labels or Instructions | ✅ | Placeholder `#RRGGBB` plus the error text "Enter a color like #1F3A5F." |
| 3.3.7 / 3.3.8 | ➖ | No redundant entry and no authentication. |
| 4.1.2 Name, Role, Value | 🔧 | Every button and input has a name; the unit test checks both variants. An **empty** colour picker announced "#000000" (a colour input can't be blank). Its name now says "Primary color picker, no color set". Colour wells announce their value (verified in Chromium's accessibility tree). |
| 4.1.3 Status Messages | 🔧 | Host status and contrast notices were already `role="status"`, and logo errors already `role="alert"`. The **row hex error** was not a live region, so a screen reader stayed silent after Enter on a bad value. It is now `role="alert"` and always in the tree (hidden by `:empty`, not `hidden`). The contrast notice region was rewritten after **every** edit, even when the copy hadn't changed, so it could re-announce on each keystroke or picker drag. It now updates only when the copy changes. |
| axe best-practice `landmark-unique` | ⚠️ | Only fires in the demo's side-by-side view, where two studios each have "Logo" and "Colors" regions. Clean with one studio per page, which is the real use. Disabled for the two-studio view only. |

## Fixes in this change

Non-visual:

- `template.ts`: the current swatch gets `role="img"`; the row error gets
  `role="alert"` and is no longer toggled with `hidden`; the footer gets a ref.
- `colors.ts`: the current swatch's name carries the host colour, or it is
  `aria-hidden`; an empty picker is named "… color picker, no color set"; the
  row error is shown and cleared through its text only.
- `element.ts`: contrast notices update only when their copy changes; the
  footer height feeds `--_footer-space`.
- `styles-sections.ts`: `scroll-margin-bottom` on panel controls (2.4.11).

Visual (the smallest change each failure required):

1. **Empty colour picker outline** (1.4.11): `.swatch:has(.pick.empty)` uses
   `--_input-border` (the token text fields already use) instead of
   `--_control-border`. Only the empty state changes; a picker showing a
   colour looks exactly as before.
2. **Detection line wraps instead of truncating** (1.4.10, 1.4.12): `.detect`
   lost `white-space: nowrap; overflow: hidden; text-overflow: ellipsis` and
   gained `overflow-wrap: anywhere`. Text that fits on one line, which is all
   of the sample data at the design width, renders identically. Only text
   that used to end in "…" now wraps.

A screenshot comparison of the demo against `main`, in both themes, showed
identical pixels in the default state. In the empty state, the only
difference was the picker outlines.

## Known limits and follow-ups

- The origin chip in the panel header still ends long origins with an
  ellipsis. No failure appeared with realistic origins at 320 px. A very long
  origin would be cut off. The full origin is still in the accessibility tree.
- The embedded variant has a transparent background and inherits the host
  page's backdrop. The focus ring and text are checked against the demo
  page. A host that puts the dark theme on a light page, or the reverse, can
  fail contrast. Hosts should match `theme` to their page.
- The "Replace" button's description points at the help text, which is
  `display: none` in the embedded variant. Screen readers still read it, so
  sighted and non-sighted users get slightly different information. That is
  harmless, but worth a look.
- A successful logo upload changes the "Yours" tile but announces nothing.
  That is not a 4.1.3 failure (no text status appears), but hosts can set
  `studio.status` to confirm it.

## Needs a real screen-reader pass (by a person)

The checks above use Chromium's accessibility tree, axe-core and scripted
keyboard runs. A person needs to confirm what these tools can't:

- **NVDA + Firefox and JAWS + Chrome (Windows), VoiceOver + Safari (macOS),
  VoiceOver (iOS) if the panel is used on mobile:**
  - The row hex error is announced once after Enter on an invalid value, and
    `aria-invalid` is reported on the field.
  - "Contrast corrected" / "Contrast too low" notices are announced politely
    after a colour change, and not again on unrelated edits.
  - The logo error (`role="alert"`) is announced for a rejected file and for a
    failed capture (`showLogoError`).
  - Host status (`studio.status = 'Theme saved.'`) is announced, and is
    announced again when the same text is set twice.
  - Colour wells read their value and the "no color set" name, and the
    native picker dialog can be used (it differs per browser and OS; Safari's
    is the system colour panel).
  - The "Current Primary: #…" image is read in browse/virtual mode next to
    each row, and the reading order is sensible.
  - The coverage meter is read as "Coverage on this app, 86 percent of
    colored surface is themeable".
  - The file dialog opened by "Replace file" returns focus to the button.
  - Region and heading navigation (D/H keys, rotor) inside the shadow root.
- **Windows High Contrast / forced colours:** swatch outlines and the meter
  have forced-colours rules, but nobody has looked at them in this pass.
- **Voice control (Dragon, Voice Control):** "click Primary color picker",
  "click Save theme".
- **Browser zoom to 400% on a real panel host** (the extension side panel),
  not just the demo.
