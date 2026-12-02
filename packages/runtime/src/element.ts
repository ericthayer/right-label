/**
 * `<right-label-theme src="/api/tenant/theme.json">` — declarative wrapper
 * around `applyTheme` for hosts that prefer markup over a script call.
 */
export class RightLabelThemeElement extends HTMLElement {
  static readonly tagName = 'right-label-theme';
  static readonly observedAttributes: readonly string[] = ['src'];
}

export function defineThemeElement(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(RightLabelThemeElement.tagName)) {
    registry.define(RightLabelThemeElement.tagName, RightLabelThemeElement);
  }
}
