/**
 * Logo replacement. CSS-first, so a framework re-render cannot revert it;
 * only the favicon `href` and the logo's accessible name need attributes.
 *
 * `LogoAsset.src` and the token map's selectors are untrusted. A logo is only
 * ever rendered through CSS `url()` or a link `href` (both script-inert), and
 * never inserted as markup. Slots go through `guardLogos` first, so the
 * tenant logo lands only on the element(s) the map was made for.
 *
 * @internal Exported as `@right-label/runtime/logo` for `@right-label/server`
 * only. Not part of the public API and not covered by semver (docs/api.md).
 */
import { HEADER_LANDMARK, isLogoSrc, isSafeScope, type LogoReplacement } from '@right-label/core';
import { cssString } from './overrides.js';

/**
 * Returns a URL that is safe to use as a logo, or null. Accepted: what core's
 * logo policy accepts (`logoSrcProblem`: https URLs, http on loopback hosts,
 * same-origin relative paths resolved against `base`, and `data:` URLs of a
 * raster or SVG image type, no control characters, bounded length).
 * Everything else (`javascript:`, `data:text/html`, `blob:`, `file:`,
 * `//host/…`, plain `http:` …) is rejected.
 */
export function safeLogoUrl(src: unknown, base: string): string | null {
  if (typeof src !== 'string') return null;
  const text = src.trim();
  if (!isLogoSrc(text)) return null;
  if (/^data:/i.test(text)) return text;
  try {
    const url = new URL(text, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** `selector`, limited to elements inside a header landmark, or inside `region` when the slot names one. */
export function confineToHeader(selector: string, region?: string): string {
  return `:where(${region ?? HEADER_LANDMARK}) :is(${selector})`;
}

/**
 * The page-logo slots it is safe to paint on `root` now. Detect decides which
 * element is the logo; this only keeps a map that no longer fits the page
 * (pinned across deploys, naive hand-written selectors, content rendered
 * later) from painting the tenant logo on anything else:
 *
 * - a header slot that matches inside a `header`/`[role=banner]` (or inside
 *   the slot's `region`, on pages without such a landmark) is confined to
 *   it, in the CSS itself, so look-alikes elsewhere (a sponsor in a sidebar,
 *   a partner wall, the footer) are never painted, also when they render
 *   later;
 * - a slot whose selector matches more elements than detect recorded
 *   (`matches`) is refused outright: the map is stale and nothing says which
 *   match is the logo.
 *
 * Favicon slots pass through; only icon links ever get their `href`.
 * Unsafe or unparsable selectors are dropped.
 */
export function guardLogos(root: Document, logos: readonly LogoReplacement[]): LogoReplacement[] {
  return keep(root, logos).map(([logo]) => logo);
}

/**
 * `guardLogos`, with the elements each kept slot matches now, so the
 * attribute step need not query them again. A favicon slot whose selector
 * does not parse is kept with no elements.
 */
function keep(root: Document, logos: readonly LogoReplacement[]): Array<[LogoReplacement, Element[]]> {
  const out: Array<[LogoReplacement, Element[]]> = [];
  for (const logo of logos) {
    const { slot } = logo;
    const icon = slot.technique === 'link-icon';
    let selector = slot.selector.trim();
    let found: Element[] = [];
    try {
      found = Array.from(root.querySelectorAll(selector));
      const inHeader = (element: Element): boolean => !!element.parentElement?.closest(slot.region ?? HEADER_LANDMARK);
      if (!icon && slot.kind === 'header' && found.some(inHeader)) {
        found = found.filter(inHeader);
        selector = confineToHeader(selector, slot.region);
      }
    } catch {
      if (!icon) continue;
    }
    if (icon) out.push([logo, found]);
    else if (found.length <= (slot.matches ?? Infinity)) {
      out.push([selector === slot.selector ? logo : { slot: { ...slot, selector }, asset: logo.asset }, found]);
    }
  }
  return out;
}

const BACKGROUND =
  'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';

/** Stylesheet text for every CSS-rendered logo on `root`. Unsafe or refused slots and unsafe assets are dropped. */
export function logoCss(logos: readonly LogoReplacement[], root: Document): string {
  return logoRules(guardLogos(root, logos), root.baseURI);
}

/**
 * Logo CSS for server rendering, where there is no DOM to run `guardLogos` on.
 * Every header slot is confined to header landmarks (or to its `region`),
 * unconditionally: the server cannot see whether the logo sits in one, and painting a look-alike
 * is worse than a header logo that only swaps once the runtime loads. The
 * match-count limit needs the page, so `right-label check` enforces it on the
 * pinned map instead. The runtime replaces this sheet with its guarded one.
 */
export function serverLogoRules(logos: readonly LogoReplacement[], base: string): string {
  return logoRules(
    logos.map((logo) =>
      logo.slot.kind === 'header' && logo.slot.technique !== 'link-icon'
        ? { slot: { ...logo.slot, selector: confineToHeader(logo.slot.selector.trim(), logo.slot.region) }, asset: logo.asset }
        : logo,
    ),
    base,
  );
}

/**
 * Stylesheet text for `logos` as given, with relative sources resolved
 * against `base`. No guarding: callers pass slots `guardLogos` (runtime) or
 * `serverLogoRules` (server) already confined.
 */
export function logoRules(logos: readonly LogoReplacement[], base: string): string {
  const rules: string[] = [];
  for (const { slot, asset } of logos) {
    if (!isSafeScope(slot.selector)) continue;
    const url = safeLogoUrl(asset.src, base);
    if (url === null) continue;
    const { selector, technique } = slot;
    if (technique === 'link-icon') continue;
    const fill = `${selector}{background-image:url(${cssString(url)})!important;${BACKGROUND}`;
    // img: the new image must not move anything, at any viewport width. The
    // host image stays the element's content, so its natural size and ratio,
    // and the box the host's rules derive from them, are untouched by
    // construction: nothing is measured or rebuilt (naturalWidth/Height round
    // a viewBox-only SVG's fractional size, 516x154 reads 300x90). It is
    // shifted out of its content box, which clips it, and the new image is
    // painted as a background fitted to that content box.
    // text: a wordmark. The text and its underline go transparent through
    // their own colours, so `color` (and every currentColor border) is
    // untouched; the children are hidden like an SVG's (below), and the logo
    // is fitted to the content box, inside the host's padding, as for img.
    rules.push(
      technique === 'img'
        ? `${fill};background-origin:content-box!important;object-position:-99999px 0!important}`
        : technique === 'text'
          ? `${fill};background-origin:content-box!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important}`
          : `${fill}}`,
    );
    // inline-svg and text: opacity, not display, so the children keep their geometry and hit-testing.
    if (technique === 'inline-svg' || technique === 'text') rules.push(`${selector}>*{opacity:0!important}`);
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
 * images' accessible name, on the slots `guardLogos` keeps, and returns those
 * slots (what `logoRules` may paint now). Idempotent, so it doubles as the
 * re-assert after a host re-render. Only icon links ever get an `href` and
 * only images a name, whatever the token map's selectors match.
 */
export function applyLogoAttributes(
  root: Document,
  logos: readonly LogoReplacement[],
  patches: AttributePatches,
): LogoReplacement[] {
  const kept = keep(root, logos);
  for (const [{ slot, asset }, elements] of kept) {
    const favicon = slot.technique === 'link-icon';
    const alt = slot.technique === 'img' && typeof asset.alt === 'string' ? asset.alt : null;
    const url = favicon || alt !== null ? safeLogoUrl(asset.src, root.baseURI) : null;
    if (url === null) continue;
    for (const element of elements) {
      if (favicon && isIconLink(element)) patches.set(element, 'href', url);
      else if (alt !== null && element.localName === 'img') label(element, slot.selector, alt, patches);
    }
  }
  return kept.map(([logo]) => logo);
}
