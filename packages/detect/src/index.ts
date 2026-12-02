import type { LogoSlot, TokenMap } from '@right-label/core';

export interface DetectOptions {
  /**
   * Returns the text of a stylesheet the page cannot read itself
   * (cross-origin without CORS). The extension supplies this; the npm path
   * usually cannot, and those sheets are then skipped.
   */
  readonly fetchStylesheet?: (href: string) => Promise<string>;
}

/** Scans a live document and describes how it expresses colour and logos. */
export function detectTokenMap(_root: Document, _options: DetectOptions = {}): Promise<TokenMap> {
  throw new Error('not implemented: detectTokenMap');
}

/** Ranked logo candidates, best first. Exposed for the studio's slot picker. */
export function detectLogoSlots(_root: Document): readonly LogoSlot[] {
  throw new Error('not implemented: detectLogoSlots');
}
