# @right-label/studio

## 0.1.1

### Patch Changes

- @right-label/core@0.1.1
  - @right-label/detect@0.1.1
  - @right-label/runtime@0.1.1

## 0.1.0

### Minor Changes

- 24687a8: First versioned release (0.1.0), the pilot-ready baseline:
  
  - `@right-label/core`: theme schema, color math and the CSS emitter, with no DOM dependency.
  - `@right-label/detect`: discovers a host page's color tokens and logo slots, keeps status colors out of brand roles, and merges same-value runs per variable.
  - `@right-label/runtime`: applies a theme to a live page, including CSS-in-JS rules inserted after apply, with a CSP nonce option for the `<style>` fallback.
  - `@right-label/server`: renders a theme into `<head>` on the server, edge or at build time for a flash-free first paint, with the logo safety policy (URL allowlist, SVG sanitizer, upload limits).
  - `@right-label/cli`: generates a pinned token map from a running app and checks it for drift in CI.
  - `@right-label/studio`: the theme editor UI as Web Components, audited against WCAG 2.2 AA.
- 6aee9b5: WebMCP tools for AI agents: new `@right-label/studio/webmcp` entry (`registerStudioTools`, `registerTools`, `getModelContext` and helpers), feature-detected and a no-op where the browser has no WebMCP. New element methods `applyEdit(spec)` and `reset()`.

### Patch Changes

- d3664a3: `right-label scan` and `check` stop with exit code 2 when a page stops answering, instead of hanging, and each stylesheet download has a hard time limit. The studio's `studio_save_theme` tool for AI agents now asks the person, and saves only when they press Save theme.
- Updated dependencies [24687a8]
- Updated dependencies [1aee730]
  - @right-label/core@0.1.0
  - @right-label/detect@0.1.0
  - @right-label/runtime@0.1.0
