# Pinned token maps

A **TokenMap** tells right-label how your app expresses color (which CSS
variables and hard-coded colors carry each brand role) and where its logos
live. In auto mode the runtime detects it on every page load. On real apps that
guess passes every corpus check on 20 pages in 24, and yours may be one of the others, so if you are a SaaS vendor letting
tenants brand your app, **pin the map**: generate it once, correct it, commit
it, and let CI tell you when a deploy has moved away from it.

```
right-label scan ──► review / edit ──► commit token-map.json ──► right-label check in CI
```

`@right-label/cli` provides both commands. It drives Chromium through
Playwright 1.40 or later, an optional peer dependency (declared in
`peerDependenciesMeta` only, so package managers never install a second copy
next to the one your end-to-end tests already use):

```sh
npm i -D @right-label/cli playwright
npx playwright install chromium
```

## 1. Scan

Run your app (dev server or a preview deployment) and scan the screens that
show your brand:

```sh
npx right-label scan http://localhost:3000/ http://localhost:3000/settings --out token-map.json
```

| Option | Meaning |
|---|---|
| `--out <file>` | Where to write the map. Default `token-map.json`. `-` writes the map to stdout and the review to stderr. An existing file is never overwritten without `--force`: it may hold your review edits. |
| `--storage-state <file>` | Playwright storage state for screens behind a login (see below). |
| `--viewport <WxH>` | Default `1440x900`. Logo sizes are measured at this size, so use the same value for `check`. |
| `--wait <selector>` | Wait until this element is visible before reading the page (client-rendered apps). |
| `--timeout <ms>` | Navigation and `--wait` timeout per page. Default 45000. Reading the page may take twice this; a page that stops answering ends the run with exit code 2. |

Each URL gets a fresh browser context. After `load` the CLI waits for network
idle (up to 10 s), web fonts and `--wait`, then runs `@right-label/detect` in the
page. Stylesheets the page cannot read itself (cross-origin, no CORS) are
fetched from Node without cookies, like the browser extension does. The page
never gets a fetch function: it reports which sheets it could not read and the
CLI fetches those itself, so a third-party script on the page cannot use the CLI
to reach your CI network. Each fetch is http(s) only, refuses redirects,
requires a `text/css` response under 5 MB, and refuses loopback, private,
link-local and other non-public addresses (checked on the address actually
connected to). The one exception is the host of the URL you passed, so a local
dev server keeps working. A sheet that is refused is counted as unreadable.
These rules cover the CLI's own fetches, not the browser's: a scanned page can
still redirect or send requests to addresses your machine can reach, as in any
browser. Scan only apps you trust.

The map is written with `"pinned": true` and without `coverage` (an auto-mode
estimate). The review summary on stdout lists, per role, the source color, the
bound variables and literal count, and the foreground; then the logo slots with
selector, technique, size and, for a header slot on a page without a header
landmark, the `region` (the bar the slot is confined to); then everything
detect was unsure about:

- variables named for a brand role whose color is off that role's hue (left unbound),
- bindings dropped by detect's per-role caps, or a scan cut short on a huge page,
- stylesheets that could not be read,
- coverage below 0.5, a missing primary role or header logo, more than one header logo slot,
- conflicts between screens (see the merge rule).

### Merge rule (several URLs)

URLs are merged in the order given; the first is the reference.

| Item | Rule |
|---|---|
| Role `source`, `foreground`, `textOn` | From the first page that detected the role. |
| Role bindings on later pages | Added only when that page sees the same source (within one channel step). A different source adds nothing and is reported as a conflict to settle by hand. |
| Variables | Unique by name + scope. The first value is kept; a later, different value is reported. |
| Literals | Union, unique by color. |
| Logo slots | Unique by kind + selector. The first size is kept; a later size more than 1 px off is reported. |

Put your most representative screen first.

### Apps behind a login

Playwright storage state is a JSON file of cookies and local storage. Produce
one with a throwaway test account, never a real user's:

```sh
# interactive: log in, then close the window
npx playwright codegen --save-storage=auth.json http://localhost:3000/login
```

or in CI with a short script:

```js
// scripts/login.mjs
import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${process.env.APP_URL}/login`);
await page.fill('input[name=email]', process.env.E2E_USER);
await page.fill('input[name=password]', process.env.E2E_PASSWORD);
await page.click('button[type=submit]');
await page.waitForURL('**/dashboard');
await page.context().storageState({ path: 'auth.json' });
await browser.close();
```

Then pass `--storage-state auth.json`. The CLI hands the path to Playwright and
only checks that the file has `cookies` and `origins`; it never prints the
file's contents, never copies it into the map, and refuses URLs with
credentials in them. `auth.json` holds live session cookies: add it to
`.gitignore`. When a URL redirects elsewhere (usually an expired session) the
CLI says so on stderr.

## 2. Review and edit

The map is yours now. Typical edits:

- **Wrong role.** Move a binding to the right role, or delete a role you do not want tenants to change.
- **Missing variables.** Add the ones the review flagged as off-hue or capped if they should follow the brand: `{ "name": "--brand-600", "scope": ":root", "value": "#1d4ed8" }`. `scope` is the selector the variable is declared on, as written in your CSS; `value` is the declared value. A binding with `hostScope` is one detect placed on the selector of a rule that paints with the variable (a black or gray `--primary` that is also your text color, so only what that rule fills takes the brand): `scope` is that rule's selector and `hostScope` is where your CSS declares the variable.
- **Literals.** `literals` are hard-coded colors (canonical hex) the runtime rewrites in the live CSSOM. Remove any that are not brand colors (a status red, a chart color).
- **Logo slots.** Keep one `header` slot for the real logo and delete the rest; tighten its `selector` to something stable (`header [data-logo]` beats `div:nth-child(2) > img`). `width` and `height` are the rendered box `check` compares against.

Optional CLI-only settings live under a `check` key, which core and the runtime
ignore:

```json
{
  "version": 1,
  "pinned": true,
  "roles": { "…": "…" },
  "logoSlots": [],
  "check": { "ignoreLiterals": ["#3b82f6"] }
}
```

`ignoreLiterals` lists hard-coded colors you reviewed and decided are not
brand colors, so `check` stops reporting them as new.

Every map the CLI reads is validated with `isTokenMap` from `@right-label/core`
and must have `"pinned": true`.

## 3. Commit

Commit `token-map.json` next to the code it describes. Serve it to the runtime
(`<right-label-theme token-map="/token-map.json">` or
`applyTheme(spec, { tokenMap })`), and to your server if you render the theme
into `<head>` (see [first-paint.md](first-paint.md)).

## 4. Check in CI

```sh
npx right-label check https://preview.example.com/ https://preview.example.com/settings --map token-map.json
```

`check` re-detects every URL and probes the page for each item of the map.
Several URLs describe one app, so items that only exist on some screens are not
drift.

| Code | Severity | Fails when |
|---|---|---|
| `variable-missing` | error | A mapped variable is declared on its scope (its `hostScope`, when it has one) on none of the checked pages. |
| `variable-changed` | error | It is declared, but no page declares the pinned value (same color within one channel step counts as unchanged). |
| `source-changed` | error | A role's source color appears on none of the pages (stylesheets, painted colors, the canvas) and detect no longer reads any role with that source. The message says what detect reads now. |
| `logo-invalid` | error | The browser rejects a slot's selector. |
| `logo-missing` | error | A slot's selector matches nothing on every checked page. |
| `logo-ambiguous` | error (warning for `link-icon`) | A slot's selector matches more elements than the slot's `matches` (1 when absent) on any page, counted as the runtime counts: for a header slot with a match inside `header`/`[role=banner]` (or inside the slot's `region`, when it names one), only the matches inside it count, because the runtime confines the slot there. So `img.logo` in both the header and the footer passes. This is the gate for server rendering, which cannot count matches itself. Several favicon links are normal; the runtime patches each. |
| `new-literals` | error | Detect finds hard-coded colors in a brand role's ramp (primary, secondary, accent; matched by source color, not role name) that are not in the map's literals, variables or `check.ignoreLiterals`. |
| `logo-resized` | warning | A slot's single match renders more than 2 px off the pinned size. |
| `stale-literals` | warning | A pinned literal appears on no page any more. Harmless; prune it. |
| `unreadable-stylesheets` | warning | A stylesheet could not be read, so drift inside it is not checked. |

Exit codes: `0` no errors, `1` drift, `2` usage, map or page-load error.
`--strict` also fails on warnings. `--json` prints
`{ ok, errors, warnings, urls, map, findings: [{ severity, code, message, urls }] }`.

When `check` fails, re-run `scan` with `--out` to a new file, diff it against
the committed map, carry your review edits over, and commit.

### GitHub Actions

Run against each successful preview deployment (Vercel, Netlify and others
report one through `deployment_status`):

```yaml
name: token map
on: deployment_status
jobs:
  check:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    env:
      APP_URL: ${{ github.event.deployment_status.environment_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      # Only for screens behind a login; skip otherwise.
      - run: node scripts/login.mjs
        env:
          E2E_USER: ${{ secrets.E2E_USER }}
          E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}
      - run: >
          npx right-label check "$APP_URL/" "$APP_URL/settings"
          --map token-map.json --storage-state auth.json
```

Use the same `--viewport` as the scan. Keep the job on a test account whose
session cannot do harm if the runner's storage state leaks.
