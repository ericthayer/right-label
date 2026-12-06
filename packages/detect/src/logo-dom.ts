/** Finds logo candidates in a document. DOM, read-only. */
import type { LogoSlot } from '@right-label/core';
import { DEFAULT_ICON_SIZE, DEFAULT_TOUCH_ICON_SIZE, labelMentionsSite, parseIconSize, rankLogos, siteNames, type LogoFeatures } from './logo-rank.js';
import { attributeSelector, buildSelector, type SelectorNode } from './selector.js';

const MAX_CANDIDATES = 600;
const BANNER = 'header, nav, [role="banner"]';
const BANNER_IMAGES = 'header img, header svg, nav img, nav svg, [role="banner"] img, [role="banner"] svg';
const LOGO_NAME = /logo|brand/i;
/** Labels a logo often carries that are not the brand's name. */
const GENERIC_LABEL = /^(home|homepage|go home|logo|menu|back)$/i;
/** Logo walls and payment marks are other companies' logos, not the host's. */
const OTHER_LOGOS = /partner|client|customer|sponsor|payment|social|vendor|carousel|testimonial/i;
/** Never `alt`, `src` or a favicon `href`: the logo swap rewrites them, so a selector on them stops matching. */
const SELECTOR_ATTRIBUTES = ['aria-label', 'role', 'href', 'data-testid', 'data-test', 'data-qa', 'rel', 'sizes', 'type'];

function queryAll(root: ParentNode, selector: string): Element[] {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function closest(element: Element, selector: string): Element | null {
  try {
    return element.closest(selector);
  } catch {
    return null;
  }
}

function classList(element: Element): string[] {
  return (element.getAttribute('class') ?? '').split(/\s+/).filter((name) => name !== '');
}

function describe(element: Element): SelectorNode[] {
  const path: SelectorNode[] = [];
  for (let node: Element | null = element; node && path.length < 40; node = node.parentElement) {
    const tag = node.tagName.toLowerCase();
    let nth = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.tagName === node.tagName) nth++;
    }
    const attributes: Record<string, string> = {};
    for (const name of SELECTOR_ATTRIBUTES) {
      const value = node.getAttribute(name);
      if (value !== null) attributes[name] = value;
    }
    const id = node.getAttribute('id');
    path.push({ tag, classes: classList(node), attributes, nthOfType: nth, ...(id ? { id } : {}) });
  }
  return path;
}

function selectorFor(root: Document, element: Element): string | null {
  return buildSelector(describe(element), (selector) => onlyMatch(root, selector, element));
}

function hasLogoName(element: Element): boolean {
  const name = `${element.getAttribute('class') ?? ''} ${element.getAttribute('id') ?? ''}`;
  return LOGO_NAME.test(name) && !OTHER_LOGOS.test(name);
}

function ancestorHasLogoName(element: Element): boolean {
  let node = element.parentElement;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    if (hasLogoName(node)) return true;
  }
  return false;
}

/** `docs.acme.com` → `acme.com`, `www.gov.uk` → `www.gov.uk`: the registrable part, approximately. */
function siteOf(hostname: string): string {
  return hostname.split('.').slice(/\.(co|com|org|gov|ac|net)\.[a-z]{2}$/.test(hostname) ? -3 : -2).join('.');
}

/** True when the link leads to another site (http(s) on another registrable domain than the page). */
function linksOffSite(root: Document, link: Element | null): boolean {
  const href = link?.getAttribute('href');
  if (href === null || href === undefined) return false;
  try {
    const base = new URL(root.baseURI || root.URL);
    const url = new URL(href, base);
    return /^https?:$/.test(base.protocol) && /^https?:$/.test(url.protocol) && siteOf(url.hostname) !== siteOf(base.hostname);
  } catch {
    return false;
  }
}

function isHomeLink(root: Document, link: Element | null): boolean {
  const href = link?.getAttribute('href');
  // `#…` stays on the current page: a placeholder or in-page link, not a link home.
  if (href === null || href === undefined || href.startsWith('#')) return false;
  if (href === '/' || href === './') return true;
  try {
    const base = new URL(root.baseURI || root.URL);
    const url = new URL(href, base);
    return url.origin === base.origin && /^\/?(index\.html?)?$/.test(url.pathname) && base.protocol.startsWith('http');
  } catch {
    return false;
  }
}

function size(element: Element): { width: number; height: number; top: number | null } {
  const rect = element.getBoundingClientRect();
  const scroll = element.ownerDocument.defaultView?.scrollY ?? 0;
  if (rect.width > 0 && rect.height > 0) return { width: rect.width, height: rect.height, top: rect.top + scroll };
  // No layout (hidden or a DOM without rendering): fall back to authored dimensions.
  const attr = (name: string): number => Number.parseFloat(element.getAttribute(name) ?? '') || 0;
  return { width: attr('width'), height: attr('height'), top: null };
}

function backgroundImageOf(element: Element): boolean {
  try {
    const image = element.ownerDocument.defaultView?.getComputedStyle(element).backgroundImage ?? '';
    return image.includes('url(');
  } catch {
    return false;
  }
}

/**
 * What the host calls itself on a banner image it names as its logo
 * (`<img class="logo" alt="Acme">` gives "Acme"). The page title often does
 * not say, and a second mark beside the logo is labelled with the same name.
 */
function bannerLogoLabels(root: Document): string[] {
  return queryAll(root, BANNER_IMAGES)
    .slice(0, 50)
    .filter(hasLogoName)
    .map((element) => (element.getAttribute('alt') ?? element.getAttribute('aria-label') ?? '').replace(/\blogo\b/gi, ' '))
    .map((label) => label.replace(/\s+/g, ' ').trim())
    .filter((label) => !GENERIC_LABEL.test(label));
}

function names(root: Document): string[] {
  const meta = queryAll(root, 'meta[property="og:site_name"], meta[name="application-name"]').map(
    (element) => element.getAttribute('content') ?? '',
  );
  meta.push(...bannerLogoLabels(root));
  let hostname = '';
  try {
    hostname = new URL(root.URL).hostname;
  } catch {
    hostname = '';
  }
  return siteNames(root.title ?? '', meta, hostname);
}

/** Image-like elements worth scoring: images and outermost inline SVGs, plus logo-named or home-link boxes with a CSS background. */
function candidateElements(root: Document): { element: Element; technique: LogoFeatures['technique'] }[] {
  const out: { element: Element; technique: LogoFeatures['technique'] }[] = [];
  const seen = new Set<Element>();
  for (const element of queryAll(root, 'img, svg')) {
    if (out.length >= MAX_CANDIDATES) break;
    const svg = element.tagName.toLowerCase() === 'svg';
    if (svg && element.parentElement && closest(element.parentElement, 'svg')) continue;
    seen.add(element);
    out.push({ element, technique: svg ? 'inline-svg' : 'img' });
  }
  const boxes = queryAll(root, '[class*="logo" i], [id*="logo" i], [class*="brand" i], header a, nav a, [role="banner"] a');
  for (const element of boxes.slice(0, 300)) {
    if (seen.has(element) || queryAll(element, 'img, svg').length > 0) continue;
    if (backgroundImageOf(element)) out.push({ element, technique: 'background-image' });
  }
  return out;
}

function featuresOf(
  root: Document,
  element: Element,
  technique: LogoFeatures['technique'],
  site: readonly string[],
  order: number,
  bannersSeen: Set<Element>,
): LogoFeatures | null {
  const banner = closest(element, BANNER);
  const firstInBanner = banner !== null && !bannersSeen.has(banner);
  if (banner) bannersSeen.add(banner);
  const link = closest(element, 'a[href]');
  const label = ['alt', 'aria-label', 'title'].map((name) => element.getAttribute(name) ?? '').join(' ') +
    ` ${element.tagName.toLowerCase() === 'svg' ? (element.querySelector('title')?.textContent ?? '') : ''}` +
    ` ${link?.getAttribute('aria-label') ?? ''}`;
  const partial = {
    inBanner: banner !== null,
    inHeader: closest(element, 'header, [role="banner"]') !== null,
    firstInBanner,
    inFooter: closest(element, 'footer, [role="contentinfo"]') !== null,
    inHomeLink: isHomeLink(root, link),
    linksOffSite: linksOffSite(root, link),
    ownLogoName: hasLogoName(element),
    ancestorLogoName: ancestorHasLogoName(element),
    labelSaysLogo: /logo/i.test(label),
    labelSaysSite: labelMentionsSite(label, site),
    sourceSaysLogo: LOGO_NAME.test((element.getAttribute('src') ?? '').split(/[?#]/)[0] ?? ''),
    inButton: closest(element, 'button, [role="button"]') !== null,
  };
  // Cheap gate before the costlier selector work: some signal beyond "is an image".
  if (!Object.values(partial).some(Boolean) || (partial.inButton && !partial.ownLogoName)) return null;
  const selector = selectorFor(root, element);
  if (selector === null) return null;
  return { technique, selector, order, ...size(element), ...partial };
}

function onlyMatch(root: Document, selector: string, element: Element): boolean {
  const found = queryAll(root, selector);
  return found.length === 1 && found[0] === element;
}

/**
 * Favicon links are told apart by `rel`, then `sizes`, `type` and `media`,
 * finally by position. Never by `href`, which the swap replaces.
 */
function iconSelector(root: Document, link: Element): string | null {
  const base = `link${attributeSelector('rel', link.getAttribute('rel') ?? '')}`;
  const candidates = [base];
  for (const name of ['sizes', 'type', 'media']) {
    const value = link.getAttribute(name);
    if (value !== null && value.length <= 200) candidates.push(base + attributeSelector(name, value));
  }
  return candidates.find((selector) => onlyMatch(root, selector, link)) ?? selectorFor(root, link);
}

function faviconSlots(root: Document): LogoSlot[] {
  const slots: LogoSlot[] = [];
  const links = queryAll(root, 'link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]');
  for (const link of links.slice(0, 20)) {
    const selector = iconSelector(root, link);
    if (selector === null) continue;
    const touch = /apple-touch-icon/i.test(link.getAttribute('rel') ?? '');
    const size = parseIconSize(link.getAttribute('sizes'), touch ? DEFAULT_TOUCH_ICON_SIZE : DEFAULT_ICON_SIZE);
    slots.push({ kind: 'favicon', selector, technique: 'link-icon', ...size, matches: 1 });
  }
  return slots;
}

/** Ranked page logos followed by favicons. Never throws. */
export function findLogoSlots(root: Document): LogoSlot[] {
  try {
    const site = names(root);
    const features: LogoFeatures[] = [];
    const bannersSeen = new Set<Element>();
    candidateElements(root).forEach(({ element, technique }, order) => {
      const found = featuresOf(root, element, technique, site, order, bannersSeen);
      if (found) features.push(found);
    });
    return [...rankLogos(features), ...faviconSlots(root)];
  } catch {
    return [];
  }
}
