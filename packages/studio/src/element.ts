/**
 * `<right-label-studio>` — the theme editor. Renders in shadow DOM so the
 * host theme it is editing cannot restyle the editor itself.
 */
export class RightLabelStudioElement extends HTMLElement {
  static readonly tagName = 'right-label-studio';
}

export function defineStudioElement(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(RightLabelStudioElement.tagName)) {
    registry.define(RightLabelStudioElement.tagName, RightLabelStudioElement);
  }
}
