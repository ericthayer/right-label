/** The one stylesheet the runtime injects. */

export interface ThemeSheet {
  /** Replaces the whole sheet. */
  set(css: string): void;
  /** True for the injected sheet itself, which must never be read back. */
  owns(sheet: unknown): boolean;
  /** True for the fallback `<style>` element or a node inside it. */
  ownsNode(node: Node): boolean;
  remove(): void;
}

/**
 * Prefers a constructable stylesheet in `adoptedStyleSheets`: it needs no
 * CSP allowance and sorts after every document stylesheet. Falls back to a
 * `<style>` element (carrying the page's nonce, when it has one).
 */
export function createThemeSheet(root: Document): ThemeSheet {
  let current = '';
  try {
    const Sheet = root.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
    const sheet = new Sheet();
    sheet.replaceSync('');
    const others = (): CSSStyleSheet[] => root.adoptedStyleSheets.filter((other) => other !== sheet);
    root.adoptedStyleSheets = [...others(), sheet];
    return {
      set(css): void {
        if (css !== current) sheet.replaceSync((current = css));
        // Stay last, after sheets the host adopted since.
        if (root.adoptedStyleSheets.at(-1) !== sheet) root.adoptedStyleSheets = [...others(), sheet];
      },
      owns: (other) => other === sheet,
      ownsNode: () => false,
      remove(): void {
        root.adoptedStyleSheets = others();
      },
    };
  } catch {
    // No constructable stylesheets here.
  }
  const element = root.createElement('style');
  element.setAttribute('data-right-label', '');
  const nonce = root.querySelector<HTMLElement>('style[nonce],script[nonce]')?.nonce;
  if (nonce) element.nonce = nonce;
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
