import { emptyThemeSpec, type ThemeSpec, type TokenMap } from '@right-label/core';

/**
 * `<right-label-studio>` — the theme editor. Renders in shadow DOM so the
 * host theme it is editing cannot restyle the editor itself.
 *
 * Hosts set `spec` and `tokenMap`, then listen for `theme-change` (every
 * edit) and `theme-save` (commit). See `StudioEventMap`.
 */
export class RightLabelStudioElement extends HTMLElement {
  static readonly tagName = 'right-label-studio';

  #spec: ThemeSpec = emptyThemeSpec();
  #tokenMap: TokenMap | null = null;

  /** The theme being edited. Setting it does not fire `theme-change`. */
  get spec(): ThemeSpec {
    return this.#spec;
  }
  set spec(value: ThemeSpec) {
    this.#spec = value;
  }

  /** What was detected on the host: current colours, logo slots, coverage. */
  get tokenMap(): TokenMap | null {
    return this.#tokenMap;
  }
  set tokenMap(value: TokenMap | null) {
    this.#tokenMap = value;
  }
}

export function defineStudioElement(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(RightLabelStudioElement.tagName)) {
    registry.define(RightLabelStudioElement.tagName, RightLabelStudioElement);
  }
}
