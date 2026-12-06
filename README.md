# right-label

Framework-agnostic white labelling for web apps. Swap the logo and a few theme
colours on any web application, without touching fonts, layout or behaviour.
The driving use case is SaaS products letting their customers brand the UI.

## How it works

```
Detect ──► Map ──► Emit ──► Apply
```

A **ThemeSpec** holds brand intent only (colours by role, logos by slot). A
**TokenMap** describes how a host app expresses colour and where its logos
live. `compileTheme(spec, tokenMap)` produces an override stylesheet limited
to colour properties.

| Mode | TokenMap | Use |
|---|---|---|
| Auto | Detected on every load | Any web app, zero config |
| Pinned | Reviewed and committed by the app owner | Stable across deploys |

## Workspace

| Path | Package | Role |
|---|---|---|
| `packages/core` | `@right-label/core` | Schema, colour math, CSS emitter. No DOM |
| `packages/detect` | `@right-label/detect` | Finds colour tokens and logo slots on a live page |
| `packages/runtime` | `@right-label/runtime` | Applies a theme; `<right-label-theme>` |
| `packages/studio` | `@right-label/studio` | Editor UI; `<right-label-studio>` |
| `packages/cli` | `@right-label/cli` | `right-label scan` / `check`: pinned maps from a running app, drift checks in CI |
| `apps/extension` | private | Chrome MV3 side panel for authoring on any URL |

Dependencies flow one way: `core` ← `detect` ← `runtime` ← `studio` ← `extension`;
`cli` uses `core` and bundles `detect` into the script it injects.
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
```

## Docs

- [Pinned token maps](docs/pinned-maps.md): scan, review, commit, check in CI.

## Status

MVP feature-complete: `core`, `detect`, `runtime`, `studio` and the extension are implemented and tested. Not yet validated against production apps.
