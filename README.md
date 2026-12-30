# right-label

Framework-agnostic white labeling for web apps. Swap the logo and a few theme
colors on any web application, without touching fonts, layout or behavior.
The driving use case is SaaS products letting their customers brand the UI.

## How it works

```
Detect ──► Map ──► Emit ──► Apply
```

A **ThemeSpec** holds brand intent only (colors by role, logos by slot). A
**TokenMap** describes how a host app expresses color and where its logos
live. `compileTheme(spec, tokenMap)` produces an override stylesheet limited
to color properties.

| Mode | TokenMap | Use |
|---|---|---|
| Auto | Detected on every load | Any web app, zero config |
| Pinned | Reviewed and committed by the app owner | Stable across deploys |

## Workspace

| Path | Package | Role |
|---|---|---|
| `packages/core` | `@right-label/core` | Schema, color math, CSS emitter. No DOM |
| `packages/detect` | `@right-label/detect` | Finds color tokens and logo slots on a live page |
| `packages/runtime` | `@right-label/runtime` | Applies a theme; `<right-label-theme>` |
| `packages/studio` | `@right-label/studio` | Editor UI; `<right-label-studio>` |
| `packages/server` | `@right-label/server` | `renderThemeHead`: the theme in the first HTML response (Node, edge, static) |
| `packages/cli` | `@right-label/cli` | `right-label scan` / `check`: pinned maps from a running app, drift checks in CI |
| `packages/right-label` | `right-label` | The bare package name, so `npx right-label` runs `@right-label/cli` |
| `apps/extension` | private | Chrome MV3 side panel for authoring on any URL |
| `apps/site` | private | Preview site and live demo, deployed to Netlify (`netlify.toml`). Build with `node apps/site/scripts/build.mjs` |

Dependencies flow one way: `core` ← `detect` ← `runtime` ← `studio` ← `extension`;
`server` uses `core` and the runtime's DOM-free logo CSS; `cli` uses `core` and bundles
`detect` into the script it injects.
The shared contracts live in `packages/core/src/types.ts`.

## Develop

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm test        # typecheck, then unit tests
pnpm build       # packages to dist/, extension to apps/extension/dist
```

Load `apps/extension/dist` as an unpacked extension in `chrome://extensions`.

Real-browser checks (need Playwright with Chromium; not part of `pnpm test`):

```sh
node packages/detect/scripts/verify-browser.mjs
node packages/runtime/scripts/verify-browser.mjs
node packages/cli/scripts/verify-browser.mjs
node packages/server/scripts/verify-browser.mjs
```

CI runs all four in the `browser` job of `.github/workflows/ci.yml`, with a pinned Playwright installed outside the workspace and found through `NODE_PATH`.

## Docs

- [Integration guide](docs/integration-guide.md): **start here.** Fit check, token map, storage, first paint, studio, CI and rollout, in order.
- [API reference](docs/api.md): every public export, the custom elements' attributes and events, and the stability promise (0.x during the pilot, semver from 1.0).
- [Embedding the studio](docs/studio.md): `<right-label-studio>` in a product's settings page; saving, validating and serving themes per tenant.
- [Pinned token maps](docs/pinned-maps.md): scan, review, commit, check in CI.
- [Flash-free first paint](docs/first-paint.md): render the theme on the server; what can and cannot be in the first frame.
- [WebMCP](docs/webmcp.md): the studio's tools for AI agents in the browser, feature-detected.
- [Logo safety](docs/logo-safety.md): what a logo source may be, the SVG sanitizer, and where each rule is enforced.
- [Framework examples](examples/README.md): Next.js (React 19), Angular and Nuxt (Vue 3) apps with server first paint and the runtime, runnable with `npm install && npm run dev`.
- [Content Security Policy](docs/content-security-policy.md): what runtime, server, studio and logos need a strict CSP (no `'unsafe-inline'`) to allow.

## Status

MVP feature-complete: `core`, `detect`, `runtime`, `studio` and the extension are implemented and tested. Not yet validated against production apps.
