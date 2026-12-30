# Launch roadmap

Status: **approved** (2026-12-11). Target: **pilot launch**, meaning Right Label running in production on one of our products, in pinned mode, for a small set of customers. If the target changes (public 1.0, commercial SaaS), milestones M0–M3 stay as they are; M4 grows.

## Exit criteria for the pilot launch

Confirmed by Eric on 2026-12-11.

| Area | Criterion |
|---|---|
| Quality | Main corpus: ≥ 20 of 24 pass, 0 fail. Held-out corpus: ≥ 4 of 6 pass, 0 fail. No status color (danger, warning, success) recolored on any site. |
| Safety | No open high or medium security finding. Runtime works under a strict CSP without `unsafe-inline`. |
| Integration | Pilot product themed in pinned mode with server first paint. `right-label check` runs in its CI. |
| Release | Versioned packages installable by the pilot team. Changelog and integration guide published. |
| Size | Runtime first-paint core within its gzip budget: the entry chunk of a code-split build plus the chunks it imports statically (core and detect external), as `packages/runtime/scripts/verify-browser.mjs` measures it. 5,225 B of 5,376 B on 2026-12-12; the on-demand chunks `style-element` (261 B) and `refetch` (209 B) load only when needed and are not counted. |

## Decisions (2026-12-11)

| Decision | Answer |
|---|---|
| Launch scope | Pilot on one of our products |
| Quality bar | 20 of 24 main corpus sites pass, 0 fail |
| License | MIT (M0-6 done) |
| Logo policy | `http:` logos are dropped; SVG animation (SMIL) is stripped |
| Registry (M3-2) | Public npm, `@right-label` scope, npm account `ethayer594` (2026-12-13); setup in docs/releasing.md |
| Pilot product (M4-1) | Chosen (2026-12-30). A private product, so it is not named in this public repository. Pilot customers: open |

## Where we are

- MVP feature-complete: core, detect, runtime, studio, server, CLI and Chrome extension. 1,050 unit tests; the four real-browser suites run in CI on every PR.
- Main corpus: 20 pass, 1 n/a, 3 warn, 0 fail. Held-out corpus: 4 pass, 2 warn, 0 fail (replay, 2026-12-30), and no status color recolored on any of the 30 sites. The main warns are Hacker News (its orange is an HTML `bgcolor`, out of reach without runtime work) and Carbon and Stripe (scripts missing from their recordings); the held-out warns are Bulma (coverage 0.27; the 3 status false recolors reported earlier were its link-blue focus ring, which the scorer no longer counts) and Fomantic (28% of brand surfaces changed).
- Done: M0-1, M0-2, M0-4, M0-6, M1-1, M1-4, M1-5, M1-6, M1-7, M1-8, M2-2, M2-5, M2-7, M2-8 (PRs #5, #7 to #15); M1-5 (gray `--primary` placed on the rules that fill with it: 0 neutral false recolors on both shadcn sites); M1-8 (Catalyst and Hacker News have no chromatic color a theme can reach; detect reports `nothingToTheme`, shown by `right-label scan` and the studio's "Nothing to theme" notice).
- M1-6 done: unnamed secondary/accent need paint on controls, are not taken from a palette demo, and not from a hue painted mostly on severity or palette variant controls (PrimeNG and PrimeVue's purple `p-button-help`). The pattern is down from 8 main sites to 2 (Python's yellow, Debian's link blue). Also fixed with it: a near-black primary no longer drags the slate text ramp into the brand (PrimeNG noir), a brand role written as text stays readable on its mapped backdrop (`RoleBinding.textOn`; Python's yellow-on-blue heading), and a declaration inside an `@media` that does not apply now is not re-declared over the value the page uses (Django's dark-scheme card color).
- M2-7 done: `examples/` holds Next.js 16 (React 19), Angular 22 (standalone, signals, OnPush) and Nuxt 4 (Vue 3 `<script setup>`) apps. Each renders the tenant's theme into the first HTML response (`@right-label/server`) and hands over to the runtime with the same pinned map; tenant switches update the theme in place (Angular, Nuxt) or reload (Next.js, through `<right-label-theme>`). They sit outside the pnpm workspace and install the packages from tarballs (`node examples/pack.mjs`) until M3-2 publishes them; the CI `examples` job type-checks and builds all three. Found on the way: importing `@right-label/runtime` during server rendering threw (`HTMLElement` is undefined); fixed, importing it in Node is now side-effect-safe, so a static import works on the server. The examples still load it with a dynamic `import()` where it is used.
- M3-6 reviewed (2026-12-30): no high findings; the medium ones in code are fixed. The last one closes when the release settings in [releasing.md](releasing.md) (steps 3 and 4) are in place.
- Live preview site and demo at rightlabel.netlify.app.

## Milestones

| | Milestone | Outcome | Can start |
|---|---|---|---|
| M0 | Foundations | Corpus recordings and browser suites are reproducible by any agent, in CI | Now |
| M1 | Detection quality | Brand color coverage up and false recolors down; meets the quality exit criteria | After M0-1 (recordings) |
| M2 | Integration readiness | Everything a product team needs to adopt it safely | Now, in parallel with M1 |
| M3 | Release | Versioned, published, documented | After M2 API freeze (M2-1) |
| M4 | Pilot | Live on one product, with measured results | After M1 and M3 |

## Backlog

Size: S under half a day, M about a day, L multi-day. **Lane** is the area an item mostly touches. Items in different lanes with no dependency between them can run in parallel without merge conflicts. **HITL** items need a person.

### M0 Foundations

| ID | Item | Lane | Size | Depends on | Done when |
|---|---|---|---|---|---|
| M0-1 | **Persist the corpus recordings.** Today the HARs exist only in one expired session's container, so no one can replay the corpus. Re-record all 30 sites and store them outside git (release asset or object storage). The runner downloads them on demand. | corpus | M | none | `node tools/corpus/run.mjs --replay` works in a fresh clone; `CURRENT.md` regenerated from the new recordings |
| M0-2 | Run the four browser suites in CI (Playwright job, Chromium cached) | infra | S | none | CI runs and gates on `verify-browser.mjs` for detect, runtime, server and CLI |
| M0-3 | Corpus replay in CI on PRs that touch detect, runtime or core, with a diff against `CURRENT.md` posted as a job summary | infra | M | M0-1, M0-2 | A PR that changes detection shows its pass/warn/fail delta |
| M0-4 | Merge PR #5 after a corpus replay confirms no regressions from the `!important` change | runtime | S | M0-1 | #5 merged, corpus unchanged or better |
| M0-5 | Headroom under the runtime budget: the first-paint core (entry chunk + static imports; `style-element` and `refetch` load on demand) at least 400 B under 5,376 B gzip. Done so far: the logo guard hands its matched elements to the attribute step, and the `<style>` fallback and stylesheet re-reads moved to on-demand chunks (#27); 5,225 B, 151 B of headroom | runtime | S | M0-4 | Runtime suite reports the first-paint core at 4,976 B gzip or less |
| M0-6 | Add a LICENSE (decision: proprietary or open source) | HITL | S | none | LICENSE file on main |

### M1 Detection quality

| ID | Item | Lane | Size | Depends on | Done when |
|---|---|---|---|---|---|
| M1-1 | **Keep status colors out of brand roles.** Danger, warning and success shades must never join a role, whatever their hue (Shoelace's red Danger button turns navy today). | detect | M | M0-1 | No status false recolors on any corpus site; Shoelace fixture added |
| M1-2 | Reach colors derived from variables: `color-mix()`, `hsl(var(--x))`, relative color syntax | detect + runtime | L | M0-1 | PrimeNG, PrimeVue, Chakra and Stripe brand surface coverage at 80% or more |
| M1-3 | Component-scoped variables: bindings declared on component selectors rather than `:root` (Mantine, Ant Design) | detect | M | M0-1 | Mantine and Ant Design brand surfaces at 90% or more |
| M1-4 | CSS-in-JS: rules inserted with `insertRule` (Emotion, styled-components) are read and overridden | runtime | M | M0-1 | Unreached `insertRule` surfaces in the corpus pattern list drop to 0 |
| M1-5 | Neutral-hinted roles: a `--primary` that is black or gray (shadcn) must not pull neutrals into the brand | detect | M | M1-1 | 0 neutral false recolors on shadcn-dashboard and shadcn-tasks |
| M1-6 | Secondary/accent chosen from unnamed hue clusters (syntax highlighting, illustrations): require usage on interactive surfaces | detect | M | M1-1 | That corpus pattern drops from 8 sites to 2 or fewer |
| M1-7 | Carbon: lift or page the 400-variable cap per role for hashed per-instance scopes | detect | S | M0-1 | Carbon passes |
| M1-8 | No primary detected (Catalyst, Hacker News): fall back to the most-used chromatic interactive color, or report "nothing to theme" clearly in studio and CLI | detect + studio | M | M1-1 | Both sites either theme correctly or show a clear message |
| M1-9 | Header logo when the page has no `header`/`[role=banner]` landmark (5 sites) | detect + runtime | M | M0-4 | 3 of the 5 sites get a correct logo swap with 0 foreign swaps |
| M1-10 | Expand the held-out corpus from 6 to 15 sites, including two internal apps | corpus + HITL | M | M0-1 | Held-out results reported in `CURRENT.md` |

M1-2, M1-3, M1-4 and M1-7 touch different modules and can run in parallel. M1-1 goes first among the role-assignment items (M1-5, M1-6, M1-8), which all touch `detect/src/roles.ts`.

### M2 Integration readiness

| ID | Item | Lane | Size | Depends on | Done when |
|---|---|---|---|---|---|
| M2-1 | API freeze: review the public exports of each package, mark internals, write `docs/api.md` | all | M | M0-4 | Exports reviewed; no breaking change without a major version |
| M2-2 | CSP: verify adopted stylesheets under `style-src 'self'` with a nonce, and document what an app must allow | runtime + docs | S | none | Runtime suite passes under a strict CSP fixture; doc section added |
| M2-3 | Shadow DOM: theme open shadow roots (web-component design systems such as Shoelace and Lit apps) | runtime | L | M0-4 | A Shoelace fixture themes inside its shadow roots; `remove()` restores them |
| M2-4 | Dark mode: themes declare light and dark values; overrides land on the host's dark scope (`.dark`, `[data-theme]`, `prefers-color-scheme`) | core + runtime + studio | L | M2-1 | shadcn and MUI fixtures theme both modes correctly |
| M2-5 | Logo safety: decide and enforce the SVG policy (types say "sanitized before it gets here"; nothing sanitizes today). Size and dimension limits on upload. | studio + core | M | none | Policy documented; studio rejects or sanitizes per policy; tests cover hostile SVG |
| M2-6 | Server-side theme validation helper: `validateThemeSpec` with error messages for the product's API layer | core + server | S | M2-1 | Exported, documented, tested |
| M2-7 | Framework guides with runnable examples: React (Next.js), Angular, Vue (Nuxt) | docs | M | M2-1 | Three example apps in `examples/`, each built in CI |
| M2-8 | Studio accessibility audit (WCAG 2.2 AA: keyboard, screen reader, contrast) and fixes | studio | M | none | axe clean; manual keyboard and NVDA pass recorded |
| M2-9 | Studio embedding guide: saving themes, per-tenant storage contract, events | docs + studio | S | M2-1 | `docs/studio.md` |
| M2-10 | Performance budget for auto mode on large pages (detect ms on the 3 slowest corpus sites) | detect | M | M0-1 | Detect under 500 ms on every corpus site |

### M3 Release

| ID | Item | Lane | Size | Depends on | Done when |
|---|---|---|---|---|---|
| M3-1 | Versioning: Changesets (or release-please), Conventional Commits check on PR titles, CHANGELOG | infra | S | M2-1 | A release PR is generated from merged changes |
| M3-2 | Publish packages: npm or a private registry (decision), with provenance; `files`, `exports` and `sideEffects` verified | infra + HITL | M | M3-1, M0-6 | `npm i @right-label/runtime` works for the pilot team |
| M3-3 | CDN build of the runtime and `<right-label-theme>` for script-tag installs | infra | S | M3-2 | Versioned URL documented |
| M3-4 | Docs site: extend apps/site with guides, API reference and the corpus report | docs | M | M2-1 | Docs live on Netlify, linked from the landing page |
| M3-5 | Chrome Web Store: icons, listing, privacy disclosure, packaged build | extension + HITL | M | M2-5 | Extension submitted for review |
| M3-6 | Security review of the whole release surface (runtime, studio, server, CLI, extension) by an independent agent, then fixes | all | M | M2-3, M2-5 | No open high or medium findings |

### M4 Pilot

| ID | Item | Lane | Size | Depends on | Done when |
|---|---|---|---|---|---|
| M4-1 | Choose the pilot product and 3 to 5 pilot customers | HITL | S | none | Product chosen (private, not named here); customers agreed |
| M4-2 | Scan and pin the pilot product's token map; review it with its team | pilot | M | M4-1, M1 | Map committed in the product repo |
| M4-3 | Integrate: runtime, server first paint, theme storage per tenant, studio in the product's settings | pilot | L | M4-2, M3-2 | Behind a feature flag in production |
| M4-4 | `right-label check` in the product's CI | pilot | S | M4-2 | Drift fails their CI |
| M4-5 | Measure: setup time, coverage on the product, support tickets, customer feedback | HITL | M | M4-3 | Pilot report written |

## Running this with parallel agents

- One agent per item, each on its own branch and PR, with CI as the gate (after M0-2 and M0-3).
- Lanes keep parallel agents out of each other's files. Within the detect lane, run role-assignment items (M1-1, M1-5, M1-6, M1-8) one after another.
- First wave, no dependencies: M0-1, M0-2, M0-6 (HITL), M2-2, M2-5, M2-8, M4-1 (HITL).
- Second wave, after M0-1: M0-4, M1-1, M1-2, M1-3, M1-4, M1-7, M2-10.
- Every quality item reports its corpus delta in its PR.
