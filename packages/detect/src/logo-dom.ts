/** Finds logo candidates in a document. DOM, read-only. */
import { HEADER_LANDMARK, type LogoSlot } from '@right-label/core';
import {
  DEFAULT_ICON_SIZE,
  DEFAULT_TOUCH_ICON_SIZE,
  HEADER_BAND,
  labelMentionsSite,
  parseIconSize,
  rankLogos,
  siteNames,
  type LogoFeatures,
} from './logo-rank.js';
import { attributeSelector, buildSelector, type SelectorNode } from './selector.js';

const MAX_CANDIDATES = 600;
const BANNER = 'header, nav, [role="banner"]';
const BANNER_IMAGES = 'header img, header svg, nav img, nav svg, [role="banner"] img, [role="banner"] svg';
const LOGO_NAME = /logo|brand/i;
/** Labels a logo often carries that are not the brand's name. */
const GENERIC_LABEL = /^(home|homepage|go home|logo|menu|back)$/i;
/** Logo walls and payment marks are other companies' logos, not the host's. */
const OTHER_LOGOS = /partner|client|customer|sponsor|payment|social|vendor|carousel|testimonial/i;
/** Boxes that may hold a text wordmark: links, and logo-, brand- or home-named elements. */
const WORDMARKS = 'a[href], [class*="logo" i], [id*="logo" i], [class*="brand" i], [class*="home" i], [class*="site-name" i]';
/**
 * A wordmark's box holds text and at most an icon-font glyph. Images, controls
 * and other links inside it make it a group (logo plus "post an ad"), not a
 * logo to paint over.
 */
const NOT_WORDMARK = 'img, svg, picture, canvas, video, iframe, input, select, textarea, button, a[href]';
const MAX_WORDMARK_LENGTH = 40;
/** A header bar spans at least this share of the viewport width. */
const BAR_WIDTH = 0.6;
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

/** Carousels and marquees rotate other companies' marks (customers, partners, press). */
const CAROUSEL = '[class*="carousel" i], [class*="marquee" i], [class*="swiper" i], [aria-roledescription="carousel"]';
/** Alike: same tag and within this share of the candidate's width and height. */
const ALIKE = 0.25;
/** This many alike images side by side is a logo wall. */
const WALL = 3;

/**
 * True when the image sits in a carousel, or in a row or grid of at least
 * three alike images within three levels: a partner, customer or sponsor
 * wall. Alike: the same tag and a similar box, alone in a sibling no larger
 * than twice its size (`li > a > img`), so a header's icon buttons are not
 * alike its logo and a sibling section holding a look-alike somewhere is not
 * a wall.
 */
function inLogoWall(root: Document, element: Element): boolean {
  if (closest(element, CAROUSEL)) return true;
  const box = element.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return false;
  const tag = element.tagName.toLowerCase();
  const near = (rect: DOMRect, scale: number): boolean =>
    rect.width >= box.width * (1 - ALIKE) && rect.width <= box.width * scale && rect.height >= box.height * (1 - ALIKE) && rect.height <= box.height * scale;
  const alike = (sibling: Element): boolean => {
    const images = sibling.localName === tag ? [sibling] : queryAll(sibling, tag);
    const image = images[0];
    return images.length === 1 && image !== undefined && near(image.getBoundingClientRect(), 1 + ALIKE) && near(sibling.getBoundingClientRect(), 2);
  };
  let child: Element = element;
  for (let node = element.parentElement, depth = 0; node && node !== root.body && depth < 3; child = node, node = node.parentElement, depth++) {
    let count = 0;
    for (const sibling of Array.from(node.children).slice(0, 50)) if (sibling === child || alike(sibling)) count++;
    if (count >= WALL) return true;
  }
  return false;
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
  text = '',
): LogoFeatures | null {
  const banner = closest(element, BANNER);
  const firstInBanner = banner !== null && !bannersSeen.has(banner);
  if (banner) bannersSeen.add(banner);
  const link = closest(element, 'a[href]');
  const label = ['alt', 'aria-label', 'title'].map((name) => element.getAttribute(name) ?? '').join(' ') +
    ` ${element.tagName.toLowerCase() === 'svg' ? (element.querySelector('title')?.textContent ?? '') : ''}` +
    ` ${link?.getAttribute('aria-label') ?? ''} ${text}`;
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
  const wall = technique !== 'text' && technique !== 'link-icon' && inLogoWall(root, element);
  return { technique, selector, order, ...size(element), ...partial, ...(wall ? { inLogoWall: true } : {}) };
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

function wordmarkText(element: Element): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Text wordmarks: a site name in the page header with no image (`<a href="/"
 * class="navbar-brand">Acme</a>`, `<div class="home"><i class="icon"></i>acme</div>`).
 * Only a box that names the site, or is named as a logo or brand itself,
 * qualifies: a "Home" link or a menu entry never does.
 */
function wordmarkCandidates(root: Document, site: readonly string[], elements: Map<string, Element>): LogoFeatures[] {
  const out: LogoFeatures[] = [];
  const bannersSeen = new Set<Element>();
  const seen = new Set<Element>();
  queryAll(root, WORDMARKS)
    .slice(0, 300)
    .forEach((element, order) => {
      // One candidate per wordmark, its outermost box: a span inside an accepted link is not another.
      if (Array.from(seen).some((outer) => outer.contains(element))) return;
      const text = wordmarkText(element);
      if (text.length < 2 || text.length > MAX_WORDMARK_LENGTH || GENERIC_LABEL.test(text)) return;
      if (queryAll(element, NOT_WORDMARK).length > 0 || closest(element, 'button, [role="button"]')) return;
      const features = featuresOf(root, element, 'text', site, order, bannersSeen, text);
      if (!features || features.top === null || features.top >= HEADER_BAND || features.inFooter) return;
      if (!labelMentionsSite(text, site) && !features.ownLogoName) return;
      seen.add(element);
      elements.set(features.selector, element);
      out.push(features);
    });
  return out;
}

/**
 * The bar that serves as the page header when no `header`/`[role=banner]`
 * holds the logo: the outermost ancestor that spans most of the viewport
 * width, is no taller than the header band and starts near the top (or is
 * fixed or sticky there). Null when there is none (a logo in a side column).
 */
function headerRegion(root: Document, element: Element): string | null {
  const view = root.defaultView;
  if (!view || closest(element, HEADER_LANDMARK)) return null;
  const viewport = root.documentElement.clientWidth || view.innerWidth;
  let region: Element | null = null;
  for (let node = element.parentElement; node && node !== root.body && node !== root.documentElement; node = node.parentElement) {
    const rect = node.getBoundingClientRect();
    if (rect.height > HEADER_BAND) break;
    if (rect.height <= 0 || rect.width < viewport * BAR_WIDTH) continue;
    const position = view.getComputedStyle(node).position;
    if (rect.top + view.scrollY < HEADER_BAND / 2 || position === 'fixed' || position === 'sticky') region = node;
  }
  return region === null ? null : selectorFor(root, region);
}

/** Ranked page logos followed by favicons. Never throws. */
export function findLogoSlots(root: Document): LogoSlot[] {
  try {
    const site = names(root);
    const features: LogoFeatures[] = [];
    const bannersSeen = new Set<Element>();
    const elements = new Map<string, Element>();
    candidateElements(root).forEach(({ element, technique }, order) => {
      const found = featuresOf(root, element, technique, site, order, bannersSeen);
      if (!found) return;
      features.push(found);
      elements.set(found.selector, element);
    });
    let slots = rankLogos(features);
    // No image logo in the header: fall back to the best text wordmark there, if any.
    if (!slots.some((slot) => slot.kind === 'header')) {
      const best = rankLogos(wordmarkCandidates(root, site, elements)).find((slot) => slot.kind === 'header');
      if (best) slots = [best, ...slots];
    }
    slots = slots.map((slot) => {
      const element = elements.get(slot.selector);
      const region = slot.kind === 'header' && element ? headerRegion(root, element) : null;
      return region === null ? slot : { ...slot, region };
    });
    return [...slots, ...faviconSlots(root)];
  } catch {
    return [];
  }
}
