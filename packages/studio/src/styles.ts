import { DARK, LIGHT, tokenDeclarations } from './tokens.js';
import { SECTION_CSS } from './styles-sections.js';

const BASE_CSS = `
:host {
  ${tokenDeclarations(DARK)}
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  color-scheme: dark;
  color: var(--_ink);
  background: var(--_ground);
  font-family: Inter, system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.4;
  --_mono: 'JetBrains Mono', ui-monospace, monospace;
  --_pad: 20px;
}
:host([theme="light"]) {
  ${tokenDeclarations(LIGHT)}
  color-scheme: light;
}
:host([hidden]) { display: none; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.root { flex: 1 0 auto; display: flex; flex-direction: column; min-width: 0; }
.vh {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}
button, input { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }

/* Buttons */
.btn {
  position: relative;
  height: 44px; padding: 0 14px;
  border-radius: 8px; border: 1px solid var(--_control-border);
  background: var(--_secondary-fill); color: var(--_ink);
  font: 500 14px Inter, system-ui, sans-serif; cursor: pointer;
  white-space: nowrap;
}
.btn:hover { border-color: var(--_muted); }
.btn-ghost { border-color: transparent; background: transparent; }
.btn-ghost:hover { border-color: var(--_control-border); }
.btn-primary {
  padding: 0 20px; border-color: var(--_primary-fill);
  background: var(--_primary-fill); color: var(--_primary-ink); font-weight: 600;
}
.btn-primary:hover { border-color: var(--_primary-fill); filter: brightness(0.94); }

/* Panel chrome */
.app-header {
  display: flex; align-items: center; gap: 10px; padding: 16px var(--_pad);
  background: var(--_panel); border-bottom: 1px solid var(--_border);
}
.mark { flex-shrink: 0; color: var(--_ink); }
.brand { font-weight: 600; font-size: 15px; letter-spacing: -0.01em; flex-grow: 1; }
.origin {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-family: var(--_mono); font-size: 12px; color: var(--_muted);
  background: var(--_divider); border-radius: 6px; padding: 4px 8px;
}
.coverage {
  display: flex; flex-direction: column; gap: 6px; padding: 12px var(--_pad);
  background: var(--_panel); border-bottom: 1px solid var(--_border);
}
.coverage-text { display: flex; justify-content: space-between; font-size: 12px; color: var(--_muted); }
.coverage-value { font-family: var(--_mono); color: var(--_ink); font-weight: 500; }
.meter { height: 4px; border-radius: 2px; background: var(--_border); overflow: hidden; }
.meter-fill { height: 4px; width: 0; background: var(--_ink); }

.intro { display: none; flex-direction: column; gap: 4px; }
.title { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.3; }
.sub { margin: 0; color: var(--_muted); }

.spacer { flex-grow: 1; }
.footer {
  position: sticky; bottom: 0; z-index: 1;
  display: flex; flex-direction: column; gap: 10px; padding: 14px var(--_pad);
  background: var(--_panel); border-top: 1px solid var(--_border);
}
.status { margin: 0; font-size: 12px; color: var(--_muted); }
.status:empty { display: none; }
.host-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.grow { flex-grow: 1; }

/* Embedded in a host settings page */
:host([variant="embedded"]) { background: transparent; --_pad: 0px; }
:host([variant="embedded"]) .root { gap: 16px; }
:host([variant="embedded"]) .app-header,
:host([variant="embedded"]) .coverage,
:host([variant="embedded"]) .spacer,
:host([variant="embedded"]) [data-panel-only] { display: none; }
:host([variant="embedded"]) .intro { display: flex; }
:host([variant="embedded"]) .footer {
  position: static; padding: 0; background: none; border: 0;
}
:host([variant="embedded"]) .buttons .grow { display: none; }
`;

const NARROW_CSS = `
:host(:not([variant="embedded"])) .root { --_pad: 16px; }
:host(:not([variant="embedded"])) .logo-actions { flex-wrap: wrap; }
:host(:not([variant="embedded"])) .logo-actions .btn { flex-basis: 100%; }
.row { column-gap: 10px; }
.hex { width: 88px; }
`;

/** Responsive rules: container queries, with a viewport fallback. */
const RESPONSIVE_CSS = `
@container (max-width: 340px) {
  ${NARROW_CSS}
}
@supports not (container-type: inline-size) {
  @media (max-width: 340px) {
    ${NARROW_CSS}
  }
}
@media (prefers-reduced-motion: no-preference) {
  .btn, .clear { transition: border-color 120ms, background-color 120ms, color 120ms; }
}
@media (forced-colors: active) {
  .meter-fill { background: CanvasText; }
  .swatch { outline: 1px solid CanvasText; }
}
`;

export const STUDIO_CSS = BASE_CSS + SECTION_CSS + RESPONSIVE_CSS;

let shared: CSSStyleSheet | null = null;

/** One constructable sheet shared by every studio instance (CSP-safe: no `<style>`). */
export function studioStyleSheet(): CSSStyleSheet {
  if (shared === null) {
    shared = new CSSStyleSheet();
    shared.replaceSync(STUDIO_CSS);
  }
  return shared;
}
