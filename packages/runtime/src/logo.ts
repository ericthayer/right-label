/**
 * Logo replacement. CSS-first, so a framework re-render cannot revert it;
 * only the favicon `href` and the logo's accessible name need attributes.
 *
 * `LogoAsset.src` and the token map's selectors are untrusted. A logo is only
 * ever rendered through CSS `url()` or a link `href` (both script-inert), and
 * never inserted as markup.
 */
import { isSafeScope, type LogoReplacement } from '@right-label/core';
import { cssString } from './overrides.js';

const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i;
const CONTROL = /[\u0000-\u001f\u007f]/;
const MAX_URL_LENGTH = 2_000_000;

/**
 * Returns a URL that is safe to use as a logo, or null. Accepted: http(s)
 * URLs, URLs relative to `base` that resolve to http(s), and `data:` URLs of
 * a raster or SVG image type. Everything else (`javascript:`, `data:text/html`,
 * `blob:`, `file:` …) is rejected.
 */
export function safeLogoUrl(src: unknown, base: string): string | null {
  if (typeof src !== 'string') return null;
  const text = src.trim();
  if (text === '' || text.length > MAX_URL_LENGTH || CONTROL.test(text)) return null;
  if (/^data:/i.test(text)) return DATA_IMAGE.test(text) ? text : null;
  try {
    const url = new URL(text, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Reads the natural size of a slot's image from the live page; null when unknown. */
export type Measure = (selector: string) => { readonly width: number; readonly height: number } | null;

const positive = (box: { readonly width: number; readonly height: number } | null): boolean =>
  !!box && box.width > 0 && box.height > 0 && box.width * box.height < 1e12;

const BACKGROUND =
  'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';

/** Stylesheet text for every CSS-rendered logo. Unsafe slots and assets are dropped. */
export function logoCss(logos: readonly LogoReplacement[], base: string, measure: Measure): string {
  const rules: string[] = [];
  for (const { slot, asset } of logos) {
    const url = safeLogoUrl(asset.src, base);
    if (url === null || !isSafeScope(slot.selector)) continue;
    const selector = slot.selector.trim();
    const image = `url(${cssString(url)})`;
    if (slot.technique === 'img') {
      // The new image must not move anything, at any viewport width. Instead of
      // locking the box in px, size containment makes the element keep the old
      // image's natural size and ratio, so the host's own width/height/max-width
      // rules size it exactly as before; the new image is fitted inside.
      // The ratio rule has no specificity, so a host `aspect-ratio` still wins.
      const measured = measure(selector);
      const box = positive(measured) ? measured : positive(slot) ? slot : null;
      const fit = box ? `;contain:size!important;contain-intrinsic-size:${box.width}px ${box.height}px!important` : '';
      rules.push(`${selector}{content:${image}!important;object-fit:contain!important${fit}}`);
      if (box) rules.push(`:where(${selector}){aspect-ratio:auto ${box.width}/${box.height}}`);
    } else if (slot.technique === 'background-image') {
      rules.push(`${selector}{background-image:${image}!important;${BACKGROUND}}`);
    } else if (slot.technique === 'inline-svg') {
      rules.push(`${selector}{background-image:${image}!important;${BACKGROUND}}`);
      // Opacity, not display: the children keep their geometry and hit-testing.
      rules.push(`${selector}>*{opacity:0!important}`);
    }
  }
  return rules.join('\n');
}

/** Attribute writes that remember what the host had, so they can be undone. */
export class AttributePatches {
  readonly #patches = new Map<Element, Map<string, { original: string | null; written: string }>>();

  set(element: Element, name: string, value: string): void {
    let names = this.#patches.get(element);
    if (!names) this.#patches.set(element, (names = new Map()));
    const current = element.getAttribute(name);
    const patch = names.get(name);
    // The host changed it since we wrote: that is the value to restore now.
    if (!patch || current !== patch.written) names.set(name, { original: current, written: value });
    else patch.written = value;
    if (current !== value) element.setAttribute(name, value);
  }

  /** Undoes one write, unless the host has since written its own value. */
  undo(element: Element, name: string): void {
    const names = this.#patches.get(element);
    const patch = names?.get(name);
    names?.delete(name);
    if (patch?.written !== element.getAttribute(name)) return;
    if (patch.original === null) element.removeAttribute(name);
    else element.setAttribute(name, patch.original);
  }

  restore(): void {
    for (const [element, names] of this.#patches) for (const name of names.keys()) this.undo(element, name);
    this.#patches.clear();
  }
}

/**
 * Gives a logo image the brand's accessible name without un-matching the
 * slot's own selector (`img[alt="Acme"]`, `a:has(img[alt])` …): `alt` when the
 * selector still matches after the write, else `aria-label`, else nothing.
 */
function label(element: Element, selector: string, text: string, patches: AttributePatches): void {
  // Once named through aria-label, stay there: no alt flip on every re-assert.
  for (const name of element.getAttribute('aria-label') === text ? ['aria-label'] : ['alt', 'aria-label']) {
    patches.set(element, name, text);
    if (element.matches(selector)) return;
    patches.undo(element, name);
  }
}

function isIconLink(element: Element): boolean {
  const rel = element.getAttribute('rel') ?? '';
  return element.localName === 'link' && /(^|\s|-)icon(\s|$)/i.test(rel) && !/stylesheet/i.test(rel);
}

/**
 * Applies the attribute half of logo replacement: favicon `href`s and the
 * images' accessible name. Idempotent, so it doubles as the re-assert after a
 * host re-render. Only icon links ever get an `href` and only images a name,
 * whatever the token map's selectors match.
 */
export function applyLogoAttributes(
  root: Document,
  logos: readonly LogoReplacement[],
  patches: AttributePatches,
): void {
  for (const { slot, asset } of logos) {
    const favicon = slot.technique === 'link-icon';
    const alt = slot.technique === 'img' && typeof asset.alt === 'string' ? asset.alt : null;
    if (!favicon && alt === null) continue;
    const url = safeLogoUrl(asset.src, root.baseURI);
    if (url === null || !isSafeScope(slot.selector)) continue;
    let elements: Element[];
    try {
      elements = Array.from(root.querySelectorAll(slot.selector));
    } catch {
      continue;
    }
    for (const element of elements) {
      if (favicon && isIconLink(element)) patches.set(element, 'href', url);
      else if (alt !== null && element.localName === 'img') label(element, slot.selector, alt, patches);
    }
  }
}
