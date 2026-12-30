# right-label real-app corpus

Answers one question: **how well does auto mode work on real apps?** It loads
~24 public, login-free pages (UI library showcases and dashboards, plus product
and legacy pages built on no library), runs `@right-label/detect` on each,
applies a fixed test theme with the detected `TokenMap` through
`@right-label/runtime`, removes it again, and scores what happened.

Private workspace package. Not published, not part of `pnpm test` or
`pnpm build`. Needs Playwright with Chromium resolvable by
`require('playwright')` (not a dependency of this repo) and the workspace's
esbuild.

## Run

From the repo root:

```sh
node tools/corpus/run.mjs                      # live: hit the real sites
node tools/corpus/run.mjs --record             # live, and save each site's network to out/har/<id>.har
node tools/corpus/run.mjs --replay             # offline: serve every request from the HARs
node tools/corpus/run.mjs --only hackernews,bootstrap-buttons
node tools/corpus/run.mjs --sites tools/corpus/sites-holdout.json --replay   # another site list
node tools/corpus/run.mjs --replay --har-dir /mnt/project-files/corpus/har/   # replay HARs kept outside the clone
node tools/corpus/run.mjs --headful            # watch it
node tools/corpus/run.mjs --rescore [--replay]  # recompute metrics from saved snapshots (no browser, no network)
node tools/corpus/shots.mjs <dir> id[:label] ...   # side-by-side before/after PNGs
```

The scoring rules have unit tests on synthetic snapshots (no browser): `node --test tools/corpus/lib/score.test.mjs`
(or `pnpm --filter @right-label/corpus test`). Not part of the root `pnpm test`.

`--sites <path>` takes another site list (same shape as `sites.json`, the
default). `sites-holdout.json` is a held-out list: sites not used while tuning
detect or runtime, run to check the results generalize. A list other than the
default writes everything (HARs, results, report) under `out/<list name>/`,
e.g. `out/sites-holdout/har/` and `out/sites-holdout/replay/report.md`, so it
never mixes with the main corpus; every flag below works the same with it.

Output (git-ignored) in `tools/corpus/out/`:

- `<id>/result.json` — the scorecard: detection report, the full detected map,
  timings, every metric below with examples, errors.
- `<id>/before.png`, `<id>/after.png` — viewport screenshots.
- `<id>/snapshots.json.gz` — the raw probe snapshots, so metric changes can be
  re-scored with `--rescore` without loading the site again.
- `report.md` — the table, status reasons, patterns grouped by cause and the
  worst false recolors.
- `har/<id>.har` — recorded network (with `--record`).
- `replay/` — results and report of a `--replay` run, kept apart from the live run.

## Recordings outside the clone

HARs are git-ignored: they hold third-party site content, so they are never
committed or pushed (the repo is public). `--har-dir <dir>` (or the
`RIGHT_LABEL_CORPUS_HARS=<dir>` environment variable; the flag wins) points
the runner at a root holding one folder per site list, `<dir>/<list name>/<id>.har`:
`<dir>/sites/` for `sites.json`, `<dir>/sites-holdout/` for
`sites-holdout.json`. It works with `--record` (writes there) and `--replay`
(reads from there). Without either, HARs stay in `out/har/` and
`out/<list name>/har/` as before. Results and reports always go to `out/`.

The project's shared recordings live in `/mnt/project-files/corpus/har/`
(`sites/`, `sites-holdout/`), each folder with a `MANIFEST.json`: site ids,
recording time per site, the commit the recorder ran at, byte size and
sha256 per HAR. A fresh clone replays them with:

```sh
pnpm install
node tools/corpus/run.mjs --replay --har-dir /mnt/project-files/corpus/har/
node tools/corpus/run.mjs --sites tools/corpus/sites-holdout.json --replay --har-dir /mnt/project-files/corpus/har/
```

A checkout whose runner predates `--har-dir` replays the same files through
symlinks: `ln -s /mnt/project-files/corpus/har/sites tools/corpus/out/har` and
`ln -s /mnt/project-files/corpus/har/sites-holdout tools/corpus/out/sites-holdout/har`.
To refresh the recordings, `--record` both lists locally, check that
`--replay` matches the live run, copy the `.har` files over and rewrite
`MANIFEST.json`. `CURRENT.md` is the replay report of the main list on the
current recordings.

Live sites change every week, so a live run is a survey, not a test. The
recorded HAR set is what becomes the regression suite: `--replay` routes every
request through `routeFromHAR` with `notFound: 'abort'`, so nothing reaches the
network; the stylesheet bridge answers from the HAR too, and the page clock
starts at the recording time (some pages derive asset URLs from the date).
After recording, `lib/har.mjs` makes each HAR replayable: it drops redirect
cycles and canceled (status -1) entries, which only terminated live thanks to
cookies, removes `Critical-CH` and hop-by-hop headers, and splits multi-line
header values (`route.fulfill` stalls on them). A replayed result lists
`failedRequests`; document, stylesheet, script or font requests missing from the HAR make the status `warn`, since
the page may then differ from the recording, and `report.md` lists each one under "Render-relevant requests
missing from the HARs" so they can be re-recorded.

One replay fallback: a request whose exact URL is not in the HAR, but whose method, origin and
path match exactly one recorded response, is served that response (`nonceServed` in
`result.json`, a note in `report.md`). These URLs differ only in their query string, a cache
buster built from `Date.now()` (`cb=1796954354579`) or a per-load id (`?id=<uuid>`), so they can
never match on replay and re-recording would not help; aborting them made the replay differ from
the recording, where they were answered. Anything else is still aborted.

## What a run does per site

1. New context: 1440×900, `deviceScaleFactor: 1`, Playwright's default desktop
   user agent, **`bypassCSP: true`**, service workers blocked.
   `bypassCSP` mirrors the extension, whose content script is not bound by the
   page's CSP; an npm integration on a strict-CSP page has to allow the
   adopted stylesheet itself. Service workers are blocked so the HAR sees every
   request (a SW-served response would bypass recording and routing).
2. One page load: `load`, then network idle (max 15 s), `document.fonts.ready`,
   1.5 s settle. No clicks, no form input, no login, no crawling.
3. Probe (`lib/probe.js`, read-only) picks a sample of up to 1500 visible
   elements: interactive, status-hinted and header elements first (max 60%),
   the rest spread evenly over the page. Snapshot A, wait 1.2 s, snapshot B,
   screenshot `before`.
4. Inject the IIFE bundle (`detect` + `core` + `runtime` built from source with
   `pnpm exec esbuild`). `detectWithReport(document, { fetchStylesheet })`,
   Before applying, pin the elements the page-logo rules match (see foreign
   logo swaps), then `applyTheme(testTheme, { tokenMap: detected, fetchStylesheet })`.
   `fetchStylesheet` is a `page.exposeFunction` bridge that fetches from Node,
   like the extension's service worker: http(s) only, no credentials, 15 s
   timeout, 5 MB cap, `text/css` (or a `.css` URL with a generic type).
5. Wait until two consecutive snapshots agree (transitions finished, max 4 s):
   snapshot C, the list of elements painted with the tenant logo, screenshot
   `after`. `remove()`, wait stable: snapshot D. Apply
   again (same map), snapshot C2, remove: a layout diff counts only when it
   reproduces in C2 and is undone in D, so tickers and carousels are not
   blamed on the tool.

Test theme: primary `#E8590C` (orange), secondary `#1F3A5F` (navy), accent
`#0F766E` (teal), header logo a 160×40 data: PNG. Surface and text are not set,
so no neutral should ever change.

## Metrics

Only **stable** elements are scored: still connected in every snapshot and
identical in A and B. Animations, carousels and host re-renders are excluded,
so they are not blamed on the tool. "Paint" is the set of color properties
that visibly paint on the element right now (text color only with own text,
border colors only with a border, fill/stroke only on SVG shapes, …), as
computed values.

| Metric | Meaning |
|---|---|
| coverage | `tokenMap.coverage` as detect reports it |
| roles found | role → detected source color |
| elements changed | stable elements whose paint changed after apply (the logo swap itself is counted apart, as `logoSwap`) |
| brand surfaces changed | of the interactive elements (button, link, active tab/item) that paint a chromatic color, or fill with a detected role source (neutral-brand hosts like shadcn), and are not status elements or `expect.notBrand` elements (below), the share that changed. Unchanged ones are listed with a guess: color not in the map / in the map but not overridden / inline style |
| not brand (`expect.notBrand`) | elements whose every chromatic color is listed in the site's `expect.notBrand.colors` in `sites.json` (±3 per channel). Not brand surfaces; if one changes it is a false recolor (`expected unchanged`), as strict as a status color |
| false recolors: status | elements with a status hint (class/id/role/aria/data attribute of the element or 2 ancestors, or short text like "Delete") that paint a red/orange/yellow/green color, and changed. Not counted (`statusRing`): only a border, outline or shadow changed, and every color it had was chromatic and not a status hue (Bulma draws a link-blue focus ring on its red, amber and green buttons). Any change to a fill, to text, or to a gray or status-hued edge still counts |
| false recolors: neutral | elements whose paint is entirely near-gray (chroma ≤ 0.08), are not brand surfaces, and changed. Attributed to the theme role whose hue the new color is nearest. Not counted: text/icons whose only change is their foreground while the background behind them (smallest sampled box containing them with an opaque background) changed too — that is the contrast fix for a recolored button (`contrastAdjusted`). The backdrop is the color the probe records behind the element (`back`: nearest ancestor, across shadow hosts, painting a background with ≥ 50% alpha; unknown when a background image is on the way); snapshots without it fall back to the smallest sampled box containing the element with an opaque background. Also not counted: (1) neutral icons/labels inside a recolored brand control whose only change is a foreground color (color/fill/stroke) that the control itself now paints (`followsControl`: the `currentColor` icon of a button the scorer already counts as a correctly recolored brand surface); (2) changes confined to paint below 10% alpha before and after (`invisible`: the same 10% cut-off the gray/brand classification uses, e.g. daisyUI's 5%-alpha `primary/10` border) |
| made hard to read | elements with own text whose contrast against their backdrop (own opaque background, else `back`) was ≥ 3:1 before apply and is below 3:1 **and** at most half of what it was after. Skipped when the backdrop is unknown, the text is transparent, or the box is ≤ 2 px (visually hidden headings). 3:1 is WCAG's minimum for large text and UI; the halving keeps a tenant color that is merely a shade lighter than the host's (orange nav text at 2.9:1 where the host's blue had 3.9:1) from counting. Examples are listed under "Text made hard to read" |
| layout diffs | stable elements whose bounding box or font-family/size/weight/line-height/letter-spacing differ after apply, reproduce in the second apply and are undone by remove(). Moves that do not are reported as `layout.notReverted` (host animation). The header logo element is excluded and checked on its own |
| logo | header slot found, rendered image changed, box size kept; `selectorLost` when the slot selector no longer matches its element after apply. `pageLogos`: logo-like elements the probe finds in the page header before injection, independently of detect: visible, inside a header/banner landmark or with its top within 200 px of the document top, not in a footer, and either an image (img, svg, picture, background-image url) inside a link to the site's home page, or any element whose class/id/alt/aria-label/title (or a parent's, two levels) says logo/brand/wordmark/site-name/site-title. It misses text-only wordmarks with no such hint (Carbon's `cds--header__name`) |
| logo swap (not a recolor) | an element whose only change is its background image becoming the tenant logo: gained where there was none, or the host's own background-image logo replaced by the test theme's logo (a `data:image/png` URL; Django's `a.logo`). Where it lands is the foreign-logo check's job |
| remove mismatches | stable elements whose paint after `remove()` differs from before apply |
| foreign logo swaps | elements painted with the tenant logo that are not the host's own header logo, shown as foreign/painted. Before apply the probe pins every element the painted logo rules' selectors match (`logo.rules` in `result.json` lists each selector with its count); after apply it finds every element, light DOM and open shadow roots, whose computed `background-image` paints the tenant logo. A painted element is foreign when it was not matched by a logo rule before apply (a selector that over-matches or drifted), sits in a footer, sits outside the page header (not inside `header`/`[role=banner]` and 200 px or more from the top), or is inside a link to another site (registrable domain; a logo that links away is that site's logo: sponsor, partner, social). Judged independently of detect's scoring, so a slot detect itself got wrong is caught too. Each one is listed with its reason under "Foreign logo swaps" in `report.md` |
| errors | console errors and page errors after injection that did not occur before it |
| detect+apply ms | wall time of `detectWithReport` and `applyTheme` in the page (apply includes fetching unreadable sheets through the bridge) |

## Status thresholds

- **fail** — the tool broke something it promises unconditionally: any layout or
  typography diff, any `remove()` mismatch, any page error introduced by
  injection, any foreign logo swap (a tenant's brand on someone else's
  content is worse than a missed logo), or the run itself crashed. These are never acceptable on any
  host, so the threshold is zero.
- **warn** — auto mode produced a visibly wrong or weak result:
  - any false recolor (status, neutral, off-theme or `expect.notBrand`; one red "Delete" turned orange is a visible bug to a tenant);
  - any text made hard to read (see Metrics);
  - fewer than 50% of brand surfaces changed (with at least 3 brand surfaces on the page: the theme visibly did not take);
  - coverage < 0.5 (detect's own estimate that most colored surface is out of reach), **unless** the scorer measured at least 3 brand surfaces and at least 75% of them changed (see below);
  - no primary role (with detect's `nothingToTheme` reason when it gives one), **unless** the page is confirmed to have nothing to theme (see n/a);
  - no header logo slot **while the page header shows a logo** (`pageLogos` non-empty; results without `pageLogos` keep warning);
  - logo box resized or not swapped, stylesheets left unreadable;
  - in replay, a render-relevant request missing from the HAR.
- **n/a** — nothing to theme: detect reports `nothingToTheme` with reason `neutral`, and the scorer independently finds no chromatic brand surface (0 brand surfaces), and no fail or warn applies. Not a pass: the page cannot show whether theming works. Counted on its own in the totals line.
- **pass** — none of the above.

Each line of "Status reasons" in `report.md` adds a `note:` for every rule below that changed
nothing to warn, so a reader sees what was set aside.

### Why these rules (changed 2026-12-12)

The corpus answers what a pilot customer sees. Four earlier warn reasons measured the harness
rather than the product; the rules that replaced them are general, and the checks for real
regressions (layout diffs, remove mismatches, foreign logos, false recolors) are as strict as
before or stricter:

- **Logo slot only where there is a logo.** A page whose header shows no logo (shadcn's
  examples: a nav bar of text links) cannot have a logo slot; warning there blamed detect for
  the page. The probe's own logo finder decides, not detect, so a logo detect misses still warns.
- **Measured brand coverage overrules detect's estimate.** detect's `coverage` is its own share of
  all colored area, so a docs page that shows every palette variant (Bootstrap's buttons page,
  Mantine's) scores low however well the brand is themed. When the scorer measured ≥ 3 brand
  surfaces and ≥ 75% changed, the estimate is overruled; 75% (not the 50% brand-surface warn line)
  so only strong evidence overrules it. With fewer surfaces (Hacker News: none) the estimate
  stands.
- **`expect.notBrand` per site.** Showcase pages carry demo variants in other palettes (Chakra's
  colorPalette rows, PrimeNG's "help" purple) and ink colors the channel-spread chroma test calls
  chromatic (Stripe's slate and navy text). Counting them as brand surfaces lowered the
  brand-surface share where nothing was wrong, and let a wrongly recolored variant count as a
  success (PrimeNG's help purple). Each `sites.json` entry may list such colors with a `why`; the
  elements leave the brand denominator and a change to any of them is a false recolor. Lists are
  colors, not selectors, so they survive re-recording; review them when a site's design changes.
- **Nothing to theme is n/a, not pass.** A page detect calls neutral, where the scorer also finds
  no chromatic brand surface (Catalyst's zinc-only demo), is the product behaving correctly, but
  it says nothing about theming quality. Calling it pass would inflate the pass count; calling it
  warn blamed the product for the page. A page whose only color is unreachable (Hacker News'
  `bgcolor` orange) is not n/a: there is something to theme and the tool cannot reach it.
- **Contrast fix, control icons, invisible paint, background logos** (Metrics above): changes a
  customer sees as correct (dark text on a newly light news bar whose backdrop was not sampled; a
  button's icon following the button) or cannot see (5% alpha) were counted as false recolors;
  a CSS-background header logo replaced by the tenant's was counted as a neutral recolor.
- **New: text made hard to read.** A recolor can be "on theme" and still make text unreadable
  (Python's yellow-on-blue slide heading turned navy-on-blue). No earlier check caught it.
- **Nonce URLs served on replay** (Recordings above).

Heuristics (status hints, gray threshold, brand-surface selection, logo finder) are
deliberately simple; the per-site lists in `result.json` and `report.md` name
each element so a human can overrule a verdict.
