/** The colour list: one row per role, each a swatch pair, label and hex field. */
import { COLOR_ROLES, type ColorRole, type ThemeSpec, type TokenMap } from '@right-label/core';
import {
  detectionOf,
  hostColor,
  normalizeColor,
  opaqueHex,
  ROLE_LABELS,
  withColor,
  withoutColor,
} from './state.js';
import { buildRow, type RowRefs } from './template.js';

/** What the rows need from the element that owns them. */
export interface EditorHost {
  readonly spec: ThemeSpec;
  edit(next: ThemeSpec): void;
}

const INVALID_TEXT = 'Enter a color like #1F3A5F.';

export class ColorRows {
  readonly #rows = new Map<ColorRole, RowRefs>();
  readonly #host: EditorHost;
  /** What each hex field showed after the last render, to tell real edits apart. */
  readonly #shown = new Map<ColorRole, string>();
  #tokenMap: TokenMap | null = null;

  constructor(container: HTMLElement, host: EditorHost) {
    this.#host = host;
    for (const role of COLOR_ROLES) {
      const refs = buildRow(container.ownerDocument, role);
      const label = ROLE_LABELS[role];
      refs.label.textContent = label;
      refs.clear.setAttribute('aria-label', `Reset ${label} to unchanged`);
      this.#wire(role, refs);
      this.#rows.set(role, refs);
      container.append(refs.row);
    }
  }

  #wire(role: ColorRole, refs: RowRefs): void {
    refs.pick.addEventListener('input', (): void => {
      this.#clearInvalid(refs);
      this.#host.edit(withColor(this.#host.spec, role, refs.pick.value.toLowerCase()));
    });
    refs.hex.addEventListener('change', (): void => {
      this.#commit(role, refs);
    });
    refs.hex.addEventListener('keydown', (event: KeyboardEvent): void => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.#commit(role, refs);
      } else if (event.key === 'Escape' && refs.hex.value !== (this.#shown.get(role) ?? '')) {
        event.preventDefault();
        this.#clearInvalid(refs);
        refs.hex.value = this.#shown.get(role) ?? '';
      }
    });
    refs.clear.addEventListener('click', (): void => {
      this.#clearInvalid(refs);
      this.#host.edit(withoutColor(this.#host.spec, role));
      refs.hex.focus();
    });
  }

  #commit(role: ColorRole, refs: RowRefs): void {
    const text = refs.hex.value.trim();
    if (text.toUpperCase() === (this.#shown.get(role) ?? '')) {
      this.#clearInvalid(refs);
      return;
    }
    if (text === '') {
      this.#clearInvalid(refs);
      if (Object.hasOwn(this.#host.spec.colors, role)) this.#host.edit(withoutColor(this.#host.spec, role));
      else refs.hex.value = this.#shown.get(role) ?? '';
      return;
    }
    const hex = normalizeColor(text);
    if (hex === null) {
      refs.hex.setAttribute('aria-invalid', 'true');
      // The row error is an alert region: writing the text announces it.
      refs.error.textContent = INVALID_TEXT;
      return;
    }
    this.#clearInvalid(refs);
    this.#host.edit(withColor(this.#host.spec, role, hex));
    this.#renderRow(role, refs, this.#host.spec, true);
  }

  #clearInvalid(refs: RowRefs): void {
    refs.hex.removeAttribute('aria-invalid');
    refs.error.textContent = '';
  }

  /**
   * Renders every row. Unless `force`, a hex field that has focus keeps what
   * the user is typing; `force` (a new spec from the host, Reset) overwrites
   * it and drops any invalid state.
   */
  render(spec: ThemeSpec, tokenMap: TokenMap | null, active: Element | null, force: boolean): void {
    this.#tokenMap = tokenMap;
    for (const [role, refs] of this.#rows) {
      if (force) this.#clearInvalid(refs);
      this.#renderRow(role, refs, spec, force || active !== refs.hex);
    }
  }

  #renderRow(role: ColorRole, refs: RowRefs, spec: ThemeSpec, writeHex: boolean): void {
    const map = this.#tokenMap;
    const raw = Object.hasOwn(spec.colors, role) ? spec.colors[role] : undefined;
    const set = typeof raw === 'string';
    const value = set ? normalizeColor(raw) : null;
    const host = hostColor(map, role);

    const label = ROLE_LABELS[role];
    refs.current.style.backgroundColor = host ?? '';
    // The "current" swatch is the only place the host's colour shows once the role is set, so name it.
    if (host === null) {
      refs.current.removeAttribute('aria-label');
      refs.current.setAttribute('aria-hidden', 'true');
    } else {
      refs.current.setAttribute('aria-label', `Current ${label}: ${host.toUpperCase()}`);
      refs.current.removeAttribute('aria-hidden');
    }
    const shownColor = value ?? (set ? null : host);
    refs.pick.value = opaqueHex(shownColor ?? '#000000');
    refs.pick.classList.toggle('empty', shownColor === null);
    // An empty picker still holds #000000 (a color input cannot be blank); say so rather than announce black.
    refs.pick.setAttribute('aria-label', shownColor === null ? `${label} color picker, no color set` : `${label} color picker`);

    const detection = set ? detectionOf(map, role) : { text: 'Unchanged', mono: false };
    refs.detect.textContent = detection.text;
    refs.detect.classList.toggle('mono', detection.mono);
    refs.clear.hidden = !set;

    if (!writeHex) return;
    const text = (set ? (value ?? raw) : (host ?? '')).toUpperCase();
    refs.hex.value = text;
    refs.hex.classList.toggle('unchanged', !set);
    this.#shown.set(role, text);
  }
}
