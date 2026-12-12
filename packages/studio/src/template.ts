/**
 * The studio's static shadow tree. The markup below is a constant (no data
 * is ever interpolated); it is parsed once into a `<template>` and cloned per
 * instance. Data is written later through `textContent` and attributes only.
 */

export const LOGO_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.png,.jpg,.jpeg,.gif,.webp,.svg';

const HALF_CIRCLE =
  '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="7.25" stroke="currentColor" stroke-width="1.5"/><path d="M9 2a7 7 0 010 14z" fill="currentColor"/></svg>';
const TRIANGLE =
  '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 2.2l7.2 12.6H1.8z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 7v3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="9" cy="12.9" r="0.9" fill="currentColor"/></svg>';

const STUDIO_MARKUP = `
<div class="root">
  <div class="app-header">
    <svg class="mark" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"><rect x="2.5" y="5.5" width="13" height="13" rx="2.5" stroke="currentColor" stroke-width="1.5"/><rect x="8.5" y="5.5" width="13" height="13" rx="2.5" fill="currentColor"/></svg>
    <span class="brand">Right Label</span>
    <span class="origin" data-ref="origin" hidden><span class="vh">Editing </span><span data-ref="originText"></span></span>
  </div>
  <div class="coverage" data-ref="coverage" hidden>
    <div class="coverage-text"><span id="coverage-label">Coverage on this app</span><span class="coverage-value" data-ref="coverageValue" aria-hidden="true"></span></div>
    <div class="meter" role="meter" aria-labelledby="coverage-label" aria-valuemin="0" aria-valuemax="100" data-ref="meter"><div class="meter-fill" data-ref="meterFill"></div></div>
  </div>
  <div class="intro">
    <h2 class="title">Make it yours</h2>
    <p class="sub">Add your logo and colors. Fonts and layout stay as they are.</p>
  </div>

  <section class="section" aria-labelledby="logo-heading">
    <div class="h" id="logo-heading" role="heading" aria-level="2" data-ref="logoHeading">Logo</div>
    <div class="card logo-card" data-ref="logoCard">
      <div class="tile-col" data-panel-only>
        <span class="tile-label">Current</span>
        <div class="tile tile-current">
          <img data-ref="currentImg" alt="Current logo" hidden>
          <span class="tile-ph" data-ref="currentPh"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="8" fill="#9AA1AD"/></svg><span>No preview</span></span>
        </div>
      </div>
      <svg class="arrow" data-panel-only aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="tile-col">
        <span class="tile-label" data-panel-only>Yours</span>
        <div class="tile tile-yours">
          <img data-ref="yoursImg" alt="" hidden>
          <span class="tile-ph" data-ref="yoursPh">No logo yet</span>
        </div>
      </div>
    </div>
    <div class="logo-actions" data-ref="logoActions">
      <button type="button" class="btn" data-ref="replace" aria-describedby="logo-help logo-error">Replace file</button>
      <button type="button" class="btn" data-ref="capture" hidden>Capture from site</button>
    </div>
    <input type="file" data-ref="file" accept="${LOGO_ACCEPT}" tabindex="-1" aria-hidden="true" hidden>
    <p class="help" id="logo-help" data-ref="logoHelp" data-panel-only></p>
    <p class="error" id="logo-error" data-ref="logoError" role="alert"></p>
  </section>

  <section class="section" aria-labelledby="colors-heading">
    <div class="section-head">
      <div class="h" id="colors-heading" role="heading" aria-level="2" data-ref="colorsHeading">Colors</div>
      <span class="hint" data-panel-only>Current → Yours</span>
    </div>
    <div class="card rows" data-ref="rows"></div>
  </section>

  <div class="notices" role="status" aria-live="polite" data-ref="notices">
    <div class="notice" data-ref="fixedNotice" hidden>${HALF_CIRCLE}<div class="notice-body"><span class="notice-title">Contrast corrected</span><span class="notice-text" data-ref="fixedText"></span></div></div>
    <div class="notice notice-warn" data-ref="warnNotice" hidden>${TRIANGLE}<div class="notice-body"><span class="notice-title">Contrast too low</span><span class="notice-text" data-ref="warnText"></span></div></div>
    <div class="notice notice-warn" data-ref="emptyNotice" hidden>${TRIANGLE}<div class="notice-body"><span class="notice-title">Nothing to theme</span><span class="notice-text" data-ref="emptyText"></span></div></div>
  </div>

  <div class="spacer"></div>
  <div class="footer" data-ref="footer">
    <div class="host-actions" data-ref="hostActions" hidden><slot name="actions" data-ref="slot"></slot></div>
    <div class="buttons" data-ref="buttons">
      <button type="button" class="btn btn-ghost" data-ref="reset">Reset</button>
      <span class="grow" data-ref="grow"></span>
      <button type="button" class="btn" data-ref="export">Export</button>
      <button type="button" class="btn btn-primary" data-ref="save">Save theme</button>
    </div>
    <p class="status" role="status" aria-live="polite" data-ref="status"></p>
  </div>
</div>`;

const ROW_MARKUP = `
<div class="row">
  <div class="swatch">
    <span class="cur" data-ref="current" role="img" aria-hidden="true"></span>
    <input type="color" class="pick" data-ref="pick">
  </div>
  <div class="meta">
    <label class="name" data-ref="label"></label>
    <span class="detect" data-ref="detect" data-panel-only></span>
  </div>
  <div class="hex-wrap">
    <button type="button" class="clear" data-ref="clear" hidden><svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
    <input type="text" class="hex" data-ref="hex" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="#RRGGBB">
  </div>
  <p class="error row-error" data-ref="error" role="alert"></p>
</div>`;

const STUDIO_REFS = [
  'origin', 'originText', 'coverage', 'coverageValue', 'meter', 'meterFill',
  'logoHeading', 'logoCard', 'currentImg', 'currentPh', 'yoursImg', 'yoursPh',
  'logoActions', 'replace', 'capture', 'file', 'logoHelp', 'logoError',
  'colorsHeading', 'rows', 'notices', 'fixedNotice', 'fixedText', 'warnNotice', 'warnText', 'emptyNotice', 'emptyText',
  'footer', 'hostActions', 'slot', 'buttons', 'reset', 'grow', 'export', 'save', 'status',
] as const;
const ROW_REFS = ['current', 'pick', 'label', 'detect', 'clear', 'hex', 'error'] as const;

export type StudioRefs = Readonly<Record<(typeof STUDIO_REFS)[number], HTMLElement>> & {
  readonly currentImg: HTMLImageElement;
  readonly yoursImg: HTMLImageElement;
  readonly file: HTMLInputElement;
  readonly replace: HTMLButtonElement;
  readonly capture: HTMLButtonElement;
  readonly reset: HTMLButtonElement;
  readonly export: HTMLButtonElement;
  readonly save: HTMLButtonElement;
  readonly slot: HTMLSlotElement;
};

export type RowRefs = Readonly<Record<(typeof ROW_REFS)[number], HTMLElement>> & {
  readonly row: HTMLElement;
  readonly pick: HTMLInputElement;
  readonly hex: HTMLInputElement;
  readonly clear: HTMLButtonElement;
  readonly label: HTMLLabelElement;
};

const templates = new Map<string, HTMLTemplateElement>();

function cloneOf(markup: string, doc: Document): DocumentFragment {
  let template = templates.get(markup);
  if (template === undefined || template.ownerDocument !== doc) {
    template = doc.createElement('template');
    template.innerHTML = markup; // static constant markup, never data
    templates.set(markup, template);
  }
  return template.content.cloneNode(true) as DocumentFragment;
}

function collect(root: ParentNode, names: readonly string[]): Record<string, HTMLElement> {
  const refs: Record<string, HTMLElement> = {};
  for (const name of names) {
    const found = root.querySelector(`[data-ref="${name}"]`);
    if (!(found instanceof HTMLElement)) throw new Error(`studio template is missing ${name}`);
    refs[name] = found;
  }
  return refs;
}

/** Builds the studio tree into `root` and returns cached element refs. */
export function buildStudio(root: ShadowRoot): StudioRefs {
  const fragment = cloneOf(STUDIO_MARKUP, root.ownerDocument);
  const refs = collect(fragment, STUDIO_REFS) as StudioRefs;
  root.append(fragment);
  return refs;
}

/** Builds one colour row; ids are derived from the (constant) role name. */
export function buildRow(doc: Document, role: string): RowRefs {
  const fragment = cloneOf(ROW_MARKUP, doc);
  const row = fragment.firstElementChild;
  if (!(row instanceof HTMLElement)) throw new Error('studio row template is empty');
  const refs = { ...collect(row, ROW_REFS), row } as RowRefs;
  row.dataset['role'] = role;
  refs.hex.id = `hex-${role}`;
  refs.label.htmlFor = refs.hex.id;
  refs.detect.id = `detect-${role}`;
  refs.error.id = `error-${role}`;
  refs.hex.setAttribute('aria-describedby', `${refs.detect.id} ${refs.error.id}`);
  return refs;
}
