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

`--sites <path>` takes another site list (same shape as `sites.json`, the
default). `sites-holdout.json` is a held-out list: sites not used while tuning
detect or runtime, run to check the results generalise. A list other than the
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
  worst false recolours.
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
cycles and cancelled (status -1) entries, which only terminated live thanks to
cookies, removes `Critical-CH` and hop-by-hop headers, and splits multi-line
header values (`route.fulfill` stalls on them). A replayed result lists
`failedRequests`; document, stylesheet, script or font requests missing from the HAR make the status `warn`, since
the page may then differ from the recording.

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
so they are not blamed on the tool. "Paint" is the set of colour properties
that visibly paint on the element right now (text colour only with own text,
border colours only with a border, fill/stroke only on SVG shapes, …), as
computed values.

| Metric | Meaning |
|---|---|
| coverage | `tokenMap.coverage` as detect reports it |
| roles found | role → detected source colour |
| elements changed | stable elements whose paint changed after apply (the logo swap itself is counted apart, as `logoSwap`) |
| brand surfaces changed | of the interactive elements (button, link, active tab/item) that paint a chromatic colour, or fill with a detected role source (neutral-brand hosts like shadcn), and are not status elements, the share that changed. An upper-bound proxy: demo pages also show non-brand variants (social-login buttons, "help" purple) that should not change. Unchanged ones are listed with a guess: colour not in the map / in the map but not overridden / inline style |
| false recolours: status | elements with a status hint (class/id/role/aria/data attribute of the element or 2 ancestors, or short text like "Delete") that paint a red/orange/yellow/green colour, and changed |
| false recolours: neutral | elements whose paint is entirely near-grey (chroma ≤ 0.08), are not brand surfaces, and changed. Attributed to the theme role whose hue the new colour is nearest. Not counted: text/icons whose only change is their foreground while the background behind them (smallest sampled box containing them with an opaque background) changed too — that is the contrast fix for a recoloured button (`contrastAdjusted`) |
| layout diffs | stable elements whose bounding box or font-family/size/weight/line-height/letter-spacing differ after apply, reproduce in the second apply and are undone by remove(). Moves that do not are reported as `layout.notReverted` (host animation). The header logo element is excluded and checked on its own |
| logo | header slot found, rendered image changed, box size kept; `selectorLost` when the slot selector no longer matches its element after apply |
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
- **warn** — auto mode produced a visibly wrong or weak result: coverage < 0.5
  (detect's own estimate that most coloured surface is out of reach), any false
  recolour (one red "Delete" turned orange is a visible bug to a tenant), fewer
  than 50% of brand surfaces changed (with at least 3 brand surfaces on the
  page: the theme visibly did not take), no primary role (with detect's
  `nothingToTheme` reason when it gives one), no header logo slot,
  logo box resized or not swapped, or stylesheets left unreadable.
- **pass** — none of the above.

Heuristics (status hints, grey threshold, brand-surface selection) are
deliberately simple; the per-site lists in `result.json` and `report.md` name
each element so a human can overrule a verdict.
