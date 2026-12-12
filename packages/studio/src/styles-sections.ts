/** Styles for the logo, colour and notice sections. */
export const SECTION_CSS = `
.section { display: flex; flex-direction: column; gap: 12px; padding: 20px var(--_pad) 8px; }
.h {
  margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--_muted); line-height: 1.4;
}
.section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.hint { font-size: 12px; color: var(--_muted); }
.card { background: var(--_panel); border: 1px solid var(--_border); border-radius: 10px; }
.help { margin: 0; font-size: 12px; color: var(--_muted); }
.error { margin: 0; font-size: 12px; color: var(--_danger); }
.error:empty { display: none; }

/* Logo */
.logo-card { display: flex; align-items: center; gap: 12px; padding: 14px; }
.tile-col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.tile-label { font-size: 12px; color: var(--_muted); }
.tile {
  height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 10px;
  border-radius: 6px; overflow: hidden;
}
.tile-current { background: var(--_stage-alt); }
.tile-yours { background: var(--_stage); border: 1px solid var(--_control-border); }
.tile img { display: block; max-height: 28px; max-width: 100%; object-fit: contain; }
.tile-ph {
  display: flex; align-items: center; gap: 8px; min-width: 0;
  font-weight: 600; font-size: 14px; color: var(--_stage-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.tile-ph svg { flex-shrink: 0; }
.arrow { margin-top: 22px; flex-shrink: 0; color: var(--_muted); }
.logo-actions { display: flex; gap: 8px; }
.logo-actions .btn { flex: 1 1 0; min-width: 0; }

/* Colours */
.rows { display: flex; flex-direction: column; overflow: hidden; }
.row {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center;
  column-gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--_divider);
}
.row:last-child { border-bottom: 0; }
.swatch { display: flex; flex-shrink: 0; border-radius: 6px; box-shadow: 0 0 0 1px var(--_control-border); }
.cur { width: 22px; height: 36px; border-radius: 6px 0 0 6px; background: var(--_divider); }
.pick {
  -webkit-appearance: none; appearance: none; display: block;
  width: 36px; height: 36px; margin: 0; padding: 0; border: 0;
  border-radius: 0 6px 6px 0; background: var(--_divider); cursor: pointer;
}
.pick::-webkit-color-swatch-wrapper { padding: 0; }
.pick::-webkit-color-swatch { border: 0; border-radius: 0 6px 6px 0; }
.pick::-moz-color-swatch { border: 0; border-radius: 0 6px 6px 0; }
.pick.empty::-webkit-color-swatch { opacity: 0; }
.pick.empty::-moz-color-swatch { opacity: 0; }
/* WCAG 1.4.11: an empty picker has no fill, so its outline must reach 3:1. */
.swatch:has(.pick.empty) { box-shadow: 0 0 0 1px var(--_input-border); }
.meta { display: flex; flex-direction: column; min-width: 0; }
.name { font-weight: 500; }
.detect {
  font-size: 11px; color: var(--_muted);
  /* WCAG 1.4.10/1.4.12: wrap rather than truncate when the text does not fit. */
  overflow-wrap: anywhere;
}
.detect.mono { font-family: var(--_mono); }
.hex-wrap { display: flex; align-items: center; gap: 4px; }
.hex {
  width: 96px; height: 36px; margin: 0; padding: 0 10px;
  border: 1px solid var(--_input-border); border-radius: 6px;
  font: 500 13px var(--_mono); color: var(--_ink); background: var(--_ground);
  text-transform: uppercase;
}
.hex::placeholder { color: var(--_muted); opacity: 1; }
.hex.unchanged { color: var(--_muted); }
.hex[aria-invalid="true"] { border-color: var(--_danger); }
.clear {
  position: relative; display: grid; place-items: center;
  width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--_muted); cursor: pointer;
}
.clear::after { content: ""; position: absolute; inset: -10px -4px; }
.clear:hover { color: var(--_ink); background: var(--_divider); }
.row-error { grid-column: 2 / -1; margin-top: 6px; }

/* Contrast notices */
.notices.has-items { display: flex; flex-direction: column; gap: 8px; padding: 12px var(--_pad) 0; }
.notice {
  display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px;
  background: var(--_panel); border: 1px solid var(--_ink); border-radius: 10px;
}
.notice svg { flex-shrink: 0; margin-top: 1px; color: var(--_ink); }
.notice-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.notice-title { font-weight: 600; }
.notice-text { font-size: 13px; color: var(--_muted); }
.notice-text > span { display: block; }

:host(:not([variant="embedded"])) .spacer { min-height: 20px; }
/* WCAG 2.4.11: keep a focused control clear of the sticky footer when it scrolls into view. */
:host(:not([variant="embedded"])) .section :is(button, input) { scroll-margin-bottom: calc(var(--_footer-space, 80px) + 8px); }

/* Embedded overrides */
:host([variant="embedded"]) .section { gap: 10px; padding: 0; }
:host([variant="embedded"]) .logo-card { padding: 12px 14px; }
:host([variant="embedded"]) .tile-yours { border-style: dashed; }
:host([variant="embedded"]) .logo-card .logo-actions .btn { flex: none; }
:host([variant="embedded"]) .notices.has-items { padding: 0; }
`;
