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
 * A constructable stylesheet in `adoptedStyleSheets`: it needs no CSP
 * allowance and sorts after every document stylesheet. Null where the browser
 * has no constructable stylesheets (Safari < 16.4, Firefox < 101); there the
 * caller loads `styleElementSheet` (style-element.ts) on demand.
 */
export function constructedSheet(root: Document): ThemeSheet | null {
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
    return null;
  }
}
