# @right-label/runtime

## 0.1.1

### Patch Changes

- @right-label/core@0.1.1
  - @right-label/detect@0.1.1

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

- Updated dependencies [24687a8]
- Updated dependencies [1aee730]
  - @right-label/core@0.1.0
  - @right-label/detect@0.1.0
