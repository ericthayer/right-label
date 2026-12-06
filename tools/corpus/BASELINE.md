<!-- Baseline from the first live corpus run, 2026-12-03, before any detect fixes. Regenerate with: node tools/corpus/run.mjs -->
# right-label corpus report

Mode: **record (rescored)** · 2026-12-03T16:32:33.023Z · 24 sites · HAR total 254.8 MB

Test theme: primary #E8590C, secondary #1F3A5F, accent #0F766E, header logo (data: PNG). Detected map, auto mode.

| site | library | coverage | roles found | elements changed | brand surfaces changed | false recolours (status/neutral/off-theme) | layout diffs | remove mismatches | detect+apply ms | status |
|---|---|---|---|---|---|---|---|---|---|---|
| shadcn-dashboard | shadcn/ui | 1.00 | p:#000000 se:#f5f5f5 a:#f5f5f5 s:#ffffff t:#000000 | 17% | 86% (6/7) | 0/130/0 | 0 | 0 | 195+24 | **warn** |
| shadcn-tasks | shadcn/ui | 1.00 | p:#000000 se:#f5f5f5 a:#f5f5f5 s:#ffffff t:#000000 | 2% | 83% (5/6) | 0/8/0 | 0 | 0 | 148+14 | **warn** |
| mui-dashboard | MUI | 0.89 | p:#1976d2 se:#9c27b0 s:#fcfcfc t:#0b0e14 | 17% | 100% (3/3) | 0/154/0 | 0 | 0 | 272+40 | **warn** |
| primeng-button | PrimeNG | 0.51 | p:#020617 s:#f8fafc t:#032f62 | 6% | 67% (40/60) | 0/0/0 | 0 | 0 | 520+53 | **pass** |
| primevue-button | PrimeVue | 0.72 | p:#020617 se:#6f42c1 a:#22863a s:#f8fafc t:#334155 | 8% | 83% (50/60) | 12/1/0 | 0 | 0 | 550+77 | **warn** |
| vuetify-buttons | Vuetify | 0.94 | p:#1867c0 se:#5cbbf6 a:#005caf s:#ffffff t:#000000de | 4% | 100% (2/2) | 0/0/0 | 0 | 0 | 1002+47 | **pass** |
| bootstrap-dashboard | Bootstrap 5.3 | 0.83 | p:#0d6efd se:#6c757d s:#ffffff t:#000000 | 23% | 94% (15/16) | 0/4/0 | 0 | 0 | 50+8 | **warn** |
| bootstrap-buttons | Bootstrap 5.3 | 0.36 | p:#0d6efd se:#6c757d a:#ab296a s:#ffffff t:#212529 | 15% | 67% (29/43) | 3/16/0 | 0 | 0 | 491+17 | **warn** |
| antd-button | Ant Design | 0.92 | p:#1677ff se:#c41d7f s:#ffffff t:#000000e0 | 2% | 6% (4/66) | 0/3/0 | 0 | 0 | 508+47 | **warn** |
| angular-material-button | Angular Material | 0.99 | p:#005cbb se:#565e71 a:#343dff s:#faf9fd t:#1a1b1f | 9% | 100% (25/25) | 0/0/0 | 0 | 0 | 73+6 | **pass** |
| chakra-button | Chakra UI | 0.36 | s:#ffffff t:#09090b | 0% | 0% (0/46) | 0/0/0 | 0 | 0 | 182+2 | **warn** |
| mantine-button | Mantine | 0.34 | p:#228be6 se:#cf222e a:#116329 s:#ffffff t:#000000 | 4% | 79% (37/47) | 2/0/0 | 0 | 0 | 535+41 | **warn** |
| radix-playground | Radix Themes | 0.88 | p:#3e63dd s:#ffffff t:#1c2024 | 24% | 100% (106/106) | 0/50/0 | 0 | 0 | 502+12 | **warn** |
| carbon-button | Carbon | 1.00 | p:#171717 se:#f5f5f5 a:#f5f5f5 s:#f4f4f4 t:#161616 | 30% | 84% (42/50) | 0/292/0 | 0 | 0 | 1492+703 | **warn** |
| catalyst-demo | Tailwind (Catalyst) | 0.99 | s:#ffffff | 0% | n/a (0/0) | 0/0/0 | 0 | 0 | 318+70 | **warn** |
| daisyui-button | Tailwind (daisyUI) | 0.93 | p:#422ad5 se:#f43098 a:#00d0bb s:#ffffff t:#18181b | 3% | 55% (16/29) | 0/18/0 | 0 | 0 | 310+37 | **warn** |
| hackernews | none | 0.10 | s:#ffffff t:#000000 | 0% | n/a (0/0) | 0/0/0 | 0 | 0 | 72+2 | **warn** |
| python-org | none | 0.45 | p:#ffd343 se:#2b5b84 s:#2b5b84 t:#444444 | 15% | 98% (40/41) | 1/0/0 | 0 | 0 | 137+30 | **warn** |
| craigslist | none | 0.74 | s:#ffffff t:#0000ee | 0% | n/a (0/0) | 0/0/0 | 0 | 0 | 143+1 | **warn** |
| wikipedia | Codex (in-house) | 0.56 | a:#3366cc s:#f8f9fa t:#202122 | 26% | 100% (166/166) | 0/0/0 | 0 | 0 | 140+11 | **warn** |
| stripe | none | 0.39 | s:#ffffff t:#000000 | 0% | 0% (0/138) | 0/0/0 | 0 | 0 | 1931+338 | **warn** |
| govuk | GOV.UK Frontend | 0.99 | p:#0f7a52 se:#1d70b8 s:#f4f8fb t:#000000 | 21% | 100% (79/79) | 0/0/5 | 0 | 0 | 78+12 | **warn** |
| sqlite | none | 0.97 | p:#044a64 s:#ffffff t:#000000 | 34% | 100% (34/34) | 0/0/0 | 0 | 0 | 8+3 | **pass** |
| debian | none | 0.66 | p:#ff6600 se:#3366ff s:#ffffff t:#222222 | 13% | 100% (26/26) | 0/0/0 | 0 | 0 | 30+6 | **warn** |

pass 4 · warn 20 · fail 0

Roles: p primary, se secondary, a accent, s surface, t text (source colours as detected).

## Status reasons

- **shadcn-dashboard** (warn): 130 false recolours; no header logo slot
- **shadcn-tasks** (warn): 8 false recolours; no header logo slot
- **mui-dashboard** (warn): 154 false recolours
- **primeng-button** (pass): all checks passed
- **primevue-button** (warn): 13 false recolours
- **vuetify-buttons** (pass): all checks passed
- **bootstrap-dashboard** (warn): 4 false recolours; no header logo slot
- **bootstrap-buttons** (warn): coverage 0.36; 19 false recolours
- **antd-button** (warn): 3 false recolours; brand surfaces changed 6%; logo not swapped: slot selector stops matching after apply
- **angular-material-button** (pass): all checks passed
- **chakra-button** (warn): coverage 0.36; brand surfaces changed 0%; no primary role
- **mantine-button** (warn): coverage 0.34; 2 false recolours
- **radix-playground** (warn): 50 false recolours
- **carbon-button** (warn): 292 false recolours; no header logo slot
- **catalyst-demo** (warn): no primary role
- **daisyui-button** (warn): 18 false recolours
- **hackernews** (warn): coverage 0.10; no primary role
- **python-org** (warn): coverage 0.45; 1 false recolours
- **craigslist** (warn): no primary role; no header logo slot
- **wikipedia** (warn): no primary role
- **stripe** (warn): coverage 0.39; brand surfaces changed 0%; no primary role
- **govuk** (warn): 5 false recolours
- **sqlite** (pass): all checks passed
- **debian** (warn): logo not swapped: slot selector stops matching after apply

## Patterns (auto-grouped by cause)

- **Neutral-named variables (gray/slate/base/text-primary/border-secondary/foreground) bound into a brand role, by name hint or by hue** — 16 site(s): shadcn-dashboard (primary: 3, e.g. --card-foreground), shadcn-dashboard (secondary: 1, e.g. --color-neutral-100), shadcn-tasks (primary: 3, e.g. --card-foreground), shadcn-tasks (secondary: 1, e.g. --color-neutral-100), mui-dashboard (primary: 10, e.g. --muidocs-palette-text-primary), mui-dashboard (secondary: 4, e.g. --muidocs-palette-text-secondary), primeng-button (primary: 14, e.g. --color-slate-400), primevue-button (primary: 8, e.g. --color-slate-400), bootstrap-dashboard (secondary: 2, e.g. --bs-gray), bootstrap-buttons (secondary: 2, e.g. --bs-gray), antd-button (secondary: 14, e.g. --ant-color-border-secondary), radix-playground (primary: 10, e.g. --slate-a1), carbon-button (primary: 10, e.g. --cds-text-primary), carbon-button (secondary: 10, e.g. --cds-text-secondary), daisyui-button (primary: 13, e.g. --color-base-100), daisyui-button (secondary: 4, e.g. --color-base-300)
- **A role was bound to a near-grey source (usually a name-hinted `--secondary`/`--primary` that is a neutral), so neutrals take the brand colour** — 11 site(s): shadcn-dashboard (primary=#000000), shadcn-dashboard (secondary=#f5f5f5), shadcn-dashboard (accent=#f5f5f5), shadcn-tasks (primary=#000000), shadcn-tasks (secondary=#f5f5f5), shadcn-tasks (accent=#f5f5f5), bootstrap-dashboard (secondary=#6c757d), bootstrap-buttons (secondary=#6c757d), carbon-button (primary=#171717), carbon-button (secondary=#f5f5f5), carbon-button (accent=#f5f5f5)
- **Grey/neutral elements were recoloured** — 10 site(s): shadcn-dashboard (130 (unknown:8, primary:122)), shadcn-tasks (8 (unknown:6, primary:2)), mui-dashboard (154 (unknown:154)), primevue-button (1 (unknown:1, accent:12)), bootstrap-dashboard (4 (secondary:4)), bootstrap-buttons (16 (unknown:6, secondary:10, accent:3)), antd-button (3 (unknown:3)), radix-playground (50 (primary:47, unknown:3)), carbon-button (292 (primary:200, unknown:92)), daisyui-button (18 (primary:18))
- **Brand surfaces left unchanged because their colour is not in the map (detected source/ramp misses the colour the page actually paints)** — 9 site(s): primeng-button (#a855f7 #e9d5ff #0ea5e9 #bae6fd), primevue-button (#0ea5e9 #bae6fd), bootstrap-dashboard (#712cf9), bootstrap-buttons (#712cf9), chakra-button (#0c5d56 #ccfbf1 #9333ea #0d9488), mantine-button (#4b6cb7 #253b67 #e47112 #5865f2), carbon-button (#0043ce #0f62fe #1d4ed8), daisyui-button (#1a77f2 #005fd8 #fee502 #f1d800), stripe (#533afd #b9b9f9 #4834db)
- **Secondary/accent chosen from an unnamed hue cluster (no variable carries the role name): often code syntax highlighting, illustration or status colours** — 7 site(s): primevue-button (secondary=#6f42c1), primevue-button (accent=#22863a), angular-material-button (accent=#343dff), mantine-button (secondary=#cf222e), mantine-button (accent=#116329), python-org (secondary=#2b5b84), debian (secondary=#3366ff)
- **No primary detected: nothing brand-coloured gets themed** — 6 site(s): chakra-button, catalyst-demo, hackernews, craigslist, wikipedia, stripe
- **No header logo slot found** — 5 site(s): shadcn-dashboard, shadcn-tasks, bootstrap-dashboard, carbon-button, craigslist
- **Brand surfaces unchanged although their colour is in the map (runtime could not reach the declaration: CSS-in-JS insertRule, shadow DOM, inline style, var() resolved elsewhere)** — 4 site(s): shadcn-dashboard (div.ml-auto.flex > div.hidden.w-full > button.inline-flex.shrink-0), shadcn-tasks (div.ml-auto.flex > div.hidden.w-full > button.inline-flex.shrink-0), bootstrap-buttons (div.bd-example.m-0 > p.d-inline-flex.gap-1 > button.btn.btn-primary "Disabled toggle butto), antd-button (div.ant-col.ant-col-xs-24 > section.acss-eivyxc > a.acss-1q8up9f.acss-1karcwn "Changelog")
- **Status-coloured elements (danger/warning/success) were recoloured** — 4 site(s): primevue-button (12 via unknown/accent), bootstrap-buttons (3 via unknown/secondary/accent), mantine-button (2 via secondary), python-org (1 via primary)
- **Logo not swapped: the runtime rewrites the img `alt`, and the detected slot selector matches on `alt`, so the swap rule stops matching** — 2 site(s): antd-button (img[alt="logo"]), debian (#logo img[alt="Debian"])
- **Brand surfaces painted by inline style attributes (never overridden by design)** — 2 site(s): mantine-button (div.m_4081bf90.mantine-Group-root > div.IQhwVq_social > a.mantine-focus-auto.mantine-activ), python-org (div.notification-bar.notification-bar--survey > span.notification-bar__message > a.button.)
- **A role hit detect's 400-variable cap; the variables cut off (often per-instance hashed scopes) are never re-declared** — 1 site(s): antd-button (a role hit the 400-variable cap)
- **Boxes moved during the run but not back after remove(): host animation, not counted as a tool layout diff** — 1 site(s): stripe (1 moved and did not move back after remove())
- **Elements recoloured to a colour that is none of the theme hues: a variable whose value is far from its role source was shifted by the source-to-theme offset (e.g. a name-hinted `--brand-colour` in a different hue than the detected primary)** — 1 site(s): govuk (5, e.g. footer.gem-c-layout-footer.govuk-footer)

## Worst false recolours per site

### shadcn-dashboard

- `g.recharts-layer.recharts-area > g.recharts-layer > path.recharts-curve.recharts-area-curve` ×2 — neutral, via primary, 67939px² — stroke: lab(0 0 0) → rgb(232, 89, 12)
- `div.container-wrapper > div.container.flex > h1.leading-tighter.text-3xl "The Foundation for your Design"` — neutral, via primary, 42812px² — color: lab(0 0 0) → rgb(232, 89, 12)
- `div.flex.flex-col > div.@container/card-header.grid > div.leading-none.font-semibold "Total Visitors"` — neutral, via primary, 9919px² — color: lab(0 0 0) → rgb(232, 89, 12)
- `div.flex.flex-col > div.flex.px-6 > div.line-clamp-1.flex "Steady performance increase"` — neutral, via primary, 7820px² — color: lab(0 0 0) → rgb(232, 89, 12)
- `div.relative.flex > div.w-full.text-sm > div.flex.h-8 "Home"` — neutral, via primary, 7648px² — color: oklab(0 0 0 / 0.7) → oklab(0.644168 0.143103 0.12743 / 0.7)

### shadcn-tasks

- `div.container-wrapper > div.container.flex > h1.leading-tighter.text-3xl "The Foundation for your Design"` — neutral, via primary, 42812px² — color: lab(0 0 0) → rgb(232, 89, 12)
- `div > div.flex.items-center > a.flex.h-7 "Tasks"` — neutral, via primary, 2093px² — color: lab(0 0 0) → rgb(232, 89, 12)
- `div.items-center.gap-2 > button.shrink-0.items-center > svg.tabler-icon.tabler-icon-copy` — neutral, via unknown, 256px² — stroke: lab(7.78201 -0.0000149012 0) → rgb(255, 255, 255)
- `div.container.flex > a.inline-flex.w-fit > svg.lucide.lucide-arrow-right` — neutral, via unknown, 144px² — stroke: lab(7.78201 -0.0000149012 0) → rgb(255, 255, 255)
- `button.shrink-0.items-center > svg.tabler-icon.tabler-icon-copy > path` ×2 — neutral, via unknown, 87px² — stroke: lab(7.78201 -0.0000149012 0) → rgb(255, 255, 255)

### mui-dashboard

- `div.MuiStack-root.css-1us41fg > div.MuiBox-root.css-zjnxj0 > h2.MuiTypography-root.MuiTypography-h6 "Overview"` — neutral, via unknown, 33178px² — color: rgb(11, 14, 20) → rgb(25, 17, 12)
- `div.MuiStack-root.css-1us41fg > div.MuiBox-root.css-zjnxj0 > h2.MuiTypography-root.MuiTypography-h6 "Details"` — neutral, via unknown, 33178px² — color: rgb(11, 14, 20) → rgb(25, 17, 12)
- `p#cookie-consent-dialog-descript.MuiTypography-root.MuiTypography-body2 "We use cookies to understand s"` — neutral, via unknown, 19278px² — color: rgb(26, 30, 35) → rgb(43, 35, 32)
- `div.MuiPaper-root.MuiPaper-outlined > div.MuiCardContent-root.css-12dasgk > h2.MuiTypography-root.MuiTypography-subtitle2 "Sessions"` — neutral, via unknown, 11732px² — color: rgb(11, 14, 20) → rgb(25, 17, 12)
- `div.MuiDataGrid-virtualScrollerRen.css-1vouojk > div.even.MuiDataGrid-row > div.MuiDataGrid-cell.MuiDataGrid-cell--textLeft "Homepage Overview"` — neutral, via unknown, 7200px² — color: rgb(11, 14, 20) → rgb(25, 17, 12)

### primevue-button

- `div.doc-section-demo-content > div.flex.justify-center > button.p-button.p-component "Success"` ×6 — status: success, via accent, 2763px² — background-color: rgb(34, 197, 94) → rgb(37, 181, 173); border-top-color: rgb(34, 197, 94) → rgb(37, 181, 173)
- `div.layout-news-container > div.layout-news-content > a.layout-news-link "Read the full story"` — neutral, via unknown, 2621px² — color: rgb(255, 255, 255) → rgb(0, 0, 0)
- `div.doc-section-demo-content > div.flex.justify-center > button.p-button.p-component` ×4 — status: success, via accent, 1260px² — background-color: rgb(34, 197, 94) → rgb(37, 181, 173); border-top-color: rgb(34, 197, 94) → rgb(37, 181, 173)
- `button.p-button.p-component > svg.p-icon.p-icon-search > path` ×2 — status: ancestor success, via accent, 150px² — fill: rgb(34, 197, 94) → rgb(37, 181, 173)

### bootstrap-dashboard

- `h6.sidebar-heading.d-flex > a.link-secondary > svg.bi` — neutral, via secondary, 256px² — fill: rgb(108, 117, 125) → rgb(31, 58, 95)
- `a.link-secondary > svg.bi > use` — neutral, via secondary, 256px² — fill: rgb(108, 117, 125) → rgb(31, 58, 95)
- `div.btn-toolbar.mb-2 > button.btn.btn-sm > svg.bi` — neutral, via secondary, 256px² — fill: rgb(108, 117, 125) → rgb(31, 58, 95)
- `button.btn.btn-sm > svg.bi > use` — neutral, via secondary, 256px² — fill: rgb(108, 117, 125) → rgb(31, 58, 95)

### bootstrap-buttons

- `div.bd-content.ps-lg-2 > div.bd-example-snippet.bd-code-snippet > div.d-flex.align-items-center` ×5 — neutral, via unknown, 33718px² — border-top-color: rgb(222, 226, 230) → rgb(33, 37, 41); border-bottom-color: rgb(222, 226, 230) → rgb(33, 37, 41)
- `div.d-flex > div.bd-search > button.bd-search-trigger` — neutral, via unknown, 9800px² — border-top-color: rgba(255, 255, 255, 0.35) → rgb(255, 255, 255); border-right-color: rgba(255, 255, 255, 0.35) → rgb(255, 255, 255)
- `div.bd-code-snippet.bd-example-snippet > div.d-flex.align-items-center > a.font-monospace.link-secondary "site/src/scss/_buttons.scss"` — neutral, via secondary, 4764px² — color: rgb(108, 117, 125) → rgb(31, 58, 95); text-decoration-color: rgba(108, 117, 125, 0) → rgba(31, 58, 95, 0)
- `div.bd-code-snippet.bd-example-snippet > div.d-flex.align-items-center > a.font-monospace.link-secondary "scss/mixins/_buttons.scss"` ×3 — neutral, via secondary, 4411px² — color: rgb(108, 117, 125) → rgb(31, 58, 95); text-decoration-color: rgba(108, 117, 125, 0) → rgba(31, 58, 95, 0)
- `div.d-md-flex.flex-md-row-reverse > div.mb-3.mb-md-0 > a.btn.btn-sm "View on GitHub"` — neutral, via secondary, 3740px² — color: rgb(108, 117, 125) → rgb(31, 58, 95)

### antd-button

- `div.acss-1ucck97 > div.ant-row.css-nsjaak > div.ant-col.ant-col-16` — neutral, via unknown, 221276px² — border-right-color: rgb(240, 240, 240) → rgb(233, 233, 233)
- `div.ant-col.ant-col-8 > ul.acss-11b5qta > li.acss-1ehfz5v` ×2 — neutral, via unknown, 29227px² — border-top-color: rgb(240, 240, 240) → rgb(233, 233, 233)

### mantine-button

- `div.m_ad8eb9d6 > div.m_4081bf90.mantine-Group-root > button.mantine-focus-auto.mantine-active` ×2 — status: danger, via secondary, 4964px² — background-color: rgb(201, 42, 42) → rgb(33, 57, 92)

### radix-playground

- `div.rt-Flex.rt-r-fd-column > div.rt-Grid.rt-r-gtc > div.rt-reset.rt-BaseCard` — neutral, via primary, 116640px² — box-shadow: oklab(0.834355 -0.000572754 -0.0182446 / → oklab(0.838546 0.0075147 0.00199387 / 0.
- `tr > td > div.rt-TableRoot.rt-r-size-2` — neutral, via unknown, 81677px² — border-top-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.; border-right-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.
- `div.rt-Flex.rt-r-fd-column > div.rt-Flex.rt-r-jc-center > div.rt-TableRoot.rt-r-size-1` — neutral, via unknown, 69379px² — border-top-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.; border-right-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.
- `tr > td > div.rt-TableRoot.rt-r-size-1` — neutral, via unknown, 66994px² — border-top-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.; border-right-color: oklab(0.809353 0.00127596 -0.0170646 / 0 → oklab(0.812778 0.008033 -0.00376739 / 0.
- `td > div.rt-Flex > a.rt-reset.rt-BaseCard` ×3 — neutral, via primary, 17440px² — box-shadow: oklab(0.834355 -0.000572754 -0.0182446 / → oklab(0.838546 0.0075147 0.00199387 / 0.

### carbon-button

- `div.cds--subgrid.cds--subgrid--wide > div.cds--sm:col-span-4.cds--md:col-span-8 > p.content-block__intro "The danger button has three di"` — neutral, via primary, 100831px² — color: rgb(22, 22, 22) → rgb(225, 86, 11)
- `div.cds--subgrid.cds--subgrid--wide > div.cds--sm:col-span-4.cds--md:col-span-8 > p "Fluid width buttons are always"` — neutral, via primary, 88227px² — color: rgb(22, 22, 22) → rgb(225, 86, 11)
- `div.cds--subgrid.cds--subgrid--wide > div.cds--sm:col-span-4.cds--md:col-span-8 > p "The launch icon should be used"` — neutral, via primary, 88227px² — color: rgb(22, 22, 22) → rgb(225, 86, 11)
- `div.cds--subgrid.cds--subgrid--wide > div.cds--sm:col-span-4.cds--md:col-span-8 > p "When using multiple buttons, t"` — neutral, via primary, 75623px² — color: rgb(22, 22, 22) → rgb(225, 86, 11)
- `div.cds--subgrid.cds--subgrid--wide > div.cds--sm:col-span-4.cds--md:col-span-8 > p "It is challenging to use a pri"` — neutral, via primary, 75623px² — color: rgb(22, 22, 22) → rgb(225, 86, 11)

### daisyui-button

- `div#button.component-preview.not-prose > div.flex.items-center > a.bg-base-100.hover:bg-primary/10` — neutral, via primary, 576px² — border-top-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05); border-right-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05)
- `div#button-sizes.component-preview.not-prose > div.flex.items-center > a.bg-base-100.hover:bg-primary/10` — neutral, via primary, 576px² — border-top-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05); border-right-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05)
- `div#responsive-button.component-preview.not-prose > div.flex.items-center > a.bg-base-100.hover:bg-primary/10` — neutral, via primary, 576px² — border-top-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05); border-right-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05)
- `div#buttons-colors.component-preview.not-prose > div.flex.items-center > a.bg-base-100.hover:bg-primary/10` — neutral, via primary, 576px² — border-top-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05); border-right-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05)
- `div#soft-buttons.component-preview.not-prose > div.flex.items-center > a.bg-base-100.hover:bg-primary/10` — neutral, via primary, 576px² — border-top-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05); border-right-color: oklab(0.45 0.0293443 -0.238199 / 0.05) → oklab(0.644168 0.143103 0.12743 / 0.05)

### python-org

- `div#success-story-1301.success-story-item > blockquote` — status: ancestor success, via primary, 74312px² — background-color: rgb(255, 223, 118) → rgb(246, 131, 81); background-image: linear-gradient(rgb(255, 229, 143) 10%,  → linear-gradient(rgb(251, 153, 111) 10%, 

### govuk

- `footer.gem-c-layout-footer.govuk-footer` — off-theme, via none, 1213920px² — border-top-color: rgb(29, 112, 184) → rgb(107, 166, 0)
- `main#content.govuk-main-wrapper.govuk-!-padding-top-0 > header.homepage-header` — off-theme, via none, 612590px² — background-color: rgb(29, 112, 184) → rgb(107, 166, 0)
- `header > div.gem-c-layout-super-navigation-` — off-theme, via none, 89280px² — background-color: rgb(29, 112, 184) → rgb(107, 166, 0); border-top-color: rgb(29, 112, 184) → rgb(107, 166, 0)
- `div.gem-c-layout-super-navigation- > div.gem-c-layout-super-navigation- > div.gem-c-layout-super-navigation-.govuk-width-container` — off-theme, via none, 58560px² — background-color: rgb(29, 112, 184) → rgb(107, 166, 0)
- `div.govuk-grid-column-full.govuk-grid-column-one-third-fr > section.homepage-section.homepage-section--promotion-sl > div.app-promo` — off-theme, via none, 43200px² — border-top-color: rgb(29, 112, 184) → rgb(107, 166, 0)
