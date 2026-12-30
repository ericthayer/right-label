# @right-label/cli

## 0.1.1

### Patch Changes

- 2ae0fbf: New `right-label` package, so `npx right-label` always runs `@right-label/cli`. The CLI declares the Playwright versions it supports (1.40 or later), and its "Playwright is required" message names both packages to install.
- @right-label/core@0.1.1

## 0.1.0

### Minor Changes

- 24687a8: First versioned release (0.1.0), the pilot-ready baseline:
  
  - `@right-label/core`: theme schema, color math and the CSS emitter, with no DOM dependency.
  - `@right-label/detect`: discovers a host page's color tokens and logo slots, keeps status colors out of brand roles, and merges same-value runs per variable.
  - `@right-label/runtime`: applies a theme to a live page, including CSS-in-JS rules inserted after apply, with a CSP nonce option for the `<style>` fallback.
  - `@right-label/server`: renders a theme into `<head>` on the server, edge or at build time for a flash-free first paint, with the logo safety policy (URL allowlist, SVG sanitizer, upload limits).
  - `@right-label/cli`: generates a pinned token map from a running app and checks it for drift in CI.
  - `@right-label/studio`: the theme editor UI as Web Components, audited against WCAG 2.2 AA.

### Patch Changes

- d3664a3: `right-label scan` and `check` stop with exit code 2 when a page stops answering, instead of hanging, and each stylesheet download has a hard time limit. The studio's `studio_save_theme` tool for AI agents now asks the person, and saves only when they press Save theme.
- 1aee730: Security review fixes. `sanitizeSvg`, `isSafeSvg` and `validateThemeSpec` reject SVG logos whose nested references would hang the browser, and no longer slow down on repeated DOCTYPEs. `renderThemeHead` output is safe as a `String.replace` replacement. The CLI strips terminal escapes and CI commands from its output and treats every non-global IPv6 address as private.
- Updated dependencies [24687a8]
- Updated dependencies [1aee730]
  - @right-label/core@0.1.0
