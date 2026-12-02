/**
 * Logo replacement. CSS-first, so a framework re-render cannot revert it;
 * only the favicon `href` and `alt` text need attributes.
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
const PX = /^\d+(\.\d+)?px$/;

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

/** Reads the box to lock for a slot from the live page; null when it is not rendered. */
export type Measure = (selector: string) => { readonly width: string; readonly height: string } | null;

function px(measured: string | undefined, fallback: number): string | null {
  if (measured !== undefined && PX.test(measured)) return measured;
  return Number.isFinite(fallback) && fallback > 0 ? `${fallback}px` : null;
}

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
      // Lock the box first: the new image's intrinsic size must not move anything.
      const box = measure(selector);
      const width = px(box?.width, slot.width);
      const height = px(box?.height, slot.height);
      const lock = width && height ? `width:${width}!important;height:${height}!important;` : '';
      rules.push(`${selector}{${lock}content:${image}!important;object-fit:contain!important}`);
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

  restore(): void {
    for (const [element, names] of this.#patches) {
      for (const [name, patch] of names) {
        // Leave it alone when the host has since written its own value.
        if (element.getAttribute(name) !== patch.written) continue;
        if (patch.original === null) element.removeAttribute(name);
        else element.setAttribute(name, patch.original);
      }
    }
    this.#patches.clear();
  }
}

function isIconLink(element: Element): boolean {
  const rel = element.getAttribute('rel') ?? '';
  return element.localName === 'link' && /(^|\s|-)icon(\s|$)/i.test(rel) && !/stylesheet/i.test(rel);
}

/**
 * Applies the attribute half of logo replacement: favicon `href`s and `alt`
 * text. Idempotent, so it doubles as the re-assert after a host re-render.
 * Only icon links ever get an `href` and only images an `alt`, whatever the
 * token map's selectors match.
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
      else if (alt !== null && element.localName === 'img') patches.set(element, 'alt', alt);
    }
  }
}
