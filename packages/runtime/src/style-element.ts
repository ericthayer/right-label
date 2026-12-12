/**
 * The theme sheet for browsers without constructable stylesheets. Imported on
 * demand (`constructedSheet` returned null), so every other browser never
 * loads it.
 */
import type { ThemeSheet } from './sheet.js';

/**
 * A `<style>` element carrying `nonce`, or else the nonce of the page's first
 * nonce'd `<style>`/`<script>`, so a nonce-based `style-src` admits it.
 */
export function styleElementSheet(root: Document, nonce?: string): ThemeSheet {
  let current = '';
  const element = root.createElement('style');
  element.setAttribute('data-right-label', '');
  const value = nonce || root.querySelector<HTMLElement>('style[nonce],script[nonce]')?.nonce;
  if (value) element.nonce = value;
  (root.head ?? root.documentElement).append(element);
  return {
    set(css): void {
      if (css !== current) element.textContent = current = css;
    },
    owns: (other) => other === element.sheet,
    ownsNode: (node) => node === element || node.parentNode === element,
    remove: () => element.remove(),
  };
}
