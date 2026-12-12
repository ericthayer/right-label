/** Samples rendered elements for colour usage. DOM, read-only, chunked. */
import { parseCssColor } from './color-values.js';
import type { ElementSample, SampleContext } from './model.js';
import { yieldToMain } from './scheduler.js';
import type { PageColors } from './usage.js';

export interface SampleResult {
  readonly samples: readonly ElementSample[];
  readonly page: PageColors;
  /** Open shadow roots met on the way, so their stylesheets can be read too. */
  readonly shadowRoots: readonly ShadowRoot[];
  /** True when a cap stopped the walk before the whole document was seen. */
  readonly truncated: boolean;
}

const MAX_SAMPLES = 2000;
const MAX_VISITED = 20000;
const MAX_SHADOW_ROOTS = 50;
const CHUNK = 150;
const INTERACTIVE = 'button, a[href], [role="button"], input[type="submit"], input[type="button"]';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'svg', 'SVG']);
/** Boxes above this area or height are cards and banners, not controls, even inside a link. */
const MAX_CONTROL_AREA = 60_000;
const MAX_CONTROL_HEIGHT = 160;
const CODE_TAGS = new Set(['PRE', 'CODE', 'KBD', 'SAMP']);
/** Syntax highlighters: Prism `.token`, highlight.js `.hljs-*`, Shiki, `.highlight`, `language-*`. */
const CODE_CLASS = /(?:^|\s)(?:token|hljs[\w-]*|shiki[\w-]*|prism[\w-]*|[\w-]*highlight[\w-]*|language-[\w-]+)(?=\s|$)/i;
const STATUS_WORD = /(?:^|[\s_-])(?:danger|error|destructive|warning|warn|success|info|alert|invalid|critical|negative)(?=$|[\s_-])/i;

interface Frame {
  readonly element: Element;
  readonly behind: string | null;
  readonly interactive: boolean;
  readonly context: SampleContext | null;
  /** Inside a severity or palette variant that is not a brand role: see `variantOf`. */
  readonly variant: boolean;
}

/** Labels of destructive actions, which hosts paint in their danger colour. */
const DESTRUCTIVE_LABEL = /^(?:delete|remove|destroy|discard)\b/i;

/**
 * Class tokens that describe the element as it is now. Utility classes with
 * a variant prefix or an arbitrary value (`aria-invalid:border-destructive`,
 * `data-[variant=danger]:bg-red-600`) apply only under that condition.
 */
function currentClasses(element: Element): string {
  return (element.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter((token) => !/[:[]/.test(token))
    .join(' ');
}

/** Class, id, role and short `data-*` values (`data-variant="danger"`, `data-severity="error"`). */
function statusHints(element: Element): string {
  let hints = `${currentClasses(element)} ${element.getAttribute('id') ?? ''} ${element.getAttribute('role') ?? ''}`;
  for (const attribute of Array.from(element.attributes)) {
    if (attribute.name.startsWith('data-') && attribute.value.length <= 30) hints += ` ${attribute.value}`;
  }
  return hints;
}

/** Code and status context, inherited by everything inside the element. */
export function contextOf(element: Element, inherited: SampleContext | null, interactive: boolean): SampleContext | null {
  if (inherited !== null) return inherited;
  if (CODE_TAGS.has(element.tagName) || CODE_CLASS.test(currentClasses(element))) return 'code';
  if (STATUS_WORD.test(statusHints(element)) || element.getAttribute('aria-invalid') === 'true') return 'status';
  const label = interactive ? (element.textContent ?? '').trim() : '';
  return label.length <= 30 && DESTRUCTIVE_LABEL.test(label) ? 'status' : null;
}

/** Severity levels that are neither status nor a brand role (PrimeNG's `help`, `contrast`). */
const VARIANT_WORD = /(?:^|\w-{1,2}|\w__)(?:help|contrast)$/i;
/** Palette hue names, as a whole class token (Fomantic's `ui purple button`). */
const HUE_WORD =
  /^(?:red|orange|amber|yellow|olive|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brown)$/i;
/** Attributes that name a control's severity or palette (`data-p-severity`, `data-palette`, `data-color-palette`). */
const VARIANT_ATTRIBUTE = /(?:^|-)(?:severity|palette|colou?r-?palette|colou?r-?scheme)$/i;
/** Values of those attributes that name a brand role or no hue at all: these are the brand, not a variant. */
const ROLE_VALUE = /^(?:|primary|secondary|accent|tertiary|brand|default|base|neutral|none)$/i;

/**
 * True when the element names a severity or palette variant that is not a
 * brand role: a class modifier `help`/`contrast` (`p-button-help`), a bare
 * hue-name class (`purple`), or a severity/palette attribute whose value is
 * not a role word (`data-p-severity="help"`, `data-palette="pink"`). Controls
 * in such a variant show the component's palette, not the host's roles.
 * Asked of controls and what they contain only.
 */
export function variantOf(element: Element, inherited: boolean): boolean {
  if (inherited) return true;
  for (const token of currentClasses(element).split(' ')) {
    if (VARIANT_WORD.test(token) || HUE_WORD.test(token)) return true;
  }
  for (const attribute of Array.from(element.attributes)) {
    if (VARIANT_ATTRIBUTE.test(attribute.name) && attribute.value.length <= 30 && !ROLE_VALUE.test(attribute.value.trim())) return true;
  }
  return false;
}

function matches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

/** Length of the text an element renders itself (not through child elements). */
function ownTextLength(element: Element): number {
  if (element.tagName === 'INPUT') {
    return matches(element, 'input[type="submit"], input[type="button"]') ? (element.getAttribute('value') ?? 'Submit').length : 0;
  }
  let length = 0;
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 3) length += (node.textContent ?? '').trim().length;
  }
  return length;
}

function isPainted(css: string): boolean {
  const parsed = parseCssColor(css);
  return parsed !== null && parsed.color.alpha >= 0.5;
}

function sampleElement(element: Element, style: CSSStyleDeclaration, frame: Frame, viewportArea: number): ElementSample | null {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (style.visibility === 'hidden' || style.opacity === '0') return null;
  const area = Math.min(rect.width * rect.height, viewportArea);
  const root = element.tagName === 'HTML' || element.tagName === 'BODY';
  const background = parseCssColor(style.backgroundColor) ? style.backgroundColor : null;
  const image = style.backgroundImage;
  const backgroundImage = typeof image === 'string' && image.includes('gradient(') ? image : null;
  const chars = ownTextLength(element);
  const fontSize = Number.parseFloat(style.fontSize) || 16;
  const borderWidth = Number.parseFloat(style.borderTopWidth) || 0;
  const hasBorder = borderWidth > 0 && style.borderTopStyle !== 'none' && style.borderTopStyle !== 'hidden';
  if (background === null && backgroundImage === null && chars === 0 && !hasBorder) return null;
  return {
    background,
    backgroundImage,
    backgroundArea: root ? viewportArea : area,
    text: chars > 0 ? style.color : null,
    textArea: chars > 0 ? Math.min(chars * fontSize * fontSize * 0.5, area) : 0,
    textBackground: background !== null && isPainted(background) ? background : frame.behind,
    border: hasBorder ? style.borderTopColor : null,
    borderArea: hasBorder ? 2 * (rect.width + rect.height) * borderWidth : 0,
    interactive: frame.interactive,
    ...(frame.interactive && (area > MAX_CONTROL_AREA || rect.height > MAX_CONTROL_HEIGHT) ? { oversized: true } : {}),
    ...(frame.context === null ? {} : { context: frame.context }),
    ...(frame.interactive && frame.variant ? { variant: true } : {}),
  };
}

/** Walks the document (and open shadow roots) in document order, sampling visible elements. */
export async function collectSamples(root: Document): Promise<SampleResult> {
  const view = root.defaultView;
  const samples: ElementSample[] = [];
  const shadowRoots: ShadowRoot[] = [];
  const html = root.documentElement;
  const empty: SampleResult = { samples, page: { background: null, text: null }, shadowRoots, truncated: false };
  if (!view || !html) return empty;
  const viewportArea = Math.max(1, (view.innerWidth || 1280) * (view.innerHeight || 800));

  let pageBackground: string | null = null;
  let pageText: string | null = null;
  try {
    const body = root.body ? view.getComputedStyle(root.body) : null;
    const htmlBackground = view.getComputedStyle(html).backgroundColor;
    pageBackground = isPainted(htmlBackground) ? htmlBackground : body && isPainted(body.backgroundColor) ? body.backgroundColor : '#ffffff';
    pageText = body ? body.color : null;
  } catch {
    // Leave the page colours unknown.
  }

  const stack: Frame[] = [{ element: html, behind: pageBackground, interactive: false, context: null, variant: false }];
  let visited = 0;
  while (stack.length > 0 && samples.length < MAX_SAMPLES && visited < MAX_VISITED) {
    const frame = stack.pop();
    if (!frame) break;
    const { element } = frame;
    if (SKIP_TAGS.has(element.tagName)) continue;
    if (++visited % CHUNK === 0) await yieldToMain();
    let behind = frame.behind;
    const interactive = frame.interactive || matches(element, INTERACTIVE);
    const context = contextOf(element, frame.context, interactive && !frame.interactive);
    // Only a control's own classes say it is a variant: a hue-named section (`section.purple`) is the host's design.
    const variant = interactive && variantOf(element, frame.variant);
    try {
      const style = view.getComputedStyle(element);
      if (style.display === 'none') continue;
      const sample = sampleElement(element, style, { element, behind, interactive, context, variant }, viewportArea);
      if (sample) {
        samples.push(sample);
        behind = sample.textBackground;
      }
    } catch {
      // An element that cannot be measured contributes nothing.
    }
    const shadow = element.shadowRoot;
    if (shadow && shadowRoots.length < MAX_SHADOW_ROOTS) shadowRoots.push(shadow);
    const children = [...Array.from(shadow?.children ?? []), ...Array.from(element.children)];
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (child) stack.push({ element: child, behind, interactive, context, variant });
    }
  }
  return {
    samples,
    page: { background: pageBackground, text: pageText },
    shadowRoots,
    truncated: stack.length > 0,
  };
}

/** The values the document root currently computes for the given custom properties. */
export function readActiveValues(root: Document, names: Iterable<string>): Map<string, string> {
  const values = new Map<string, string>();
  try {
    const view = root.defaultView;
    if (!view || !root.documentElement) return values;
    const onRoot = view.getComputedStyle(root.documentElement);
    const onBody = root.body ? view.getComputedStyle(root.body) : null;
    let budget = 5000;
    for (const name of names) {
      if (values.has(name)) continue;
      if (--budget < 0) break;
      const value = onRoot.getPropertyValue(name).trim() || (onBody?.getPropertyValue(name).trim() ?? '');
      if (value !== '') values.set(name, value);
    }
  } catch {
    // Without computed styles nothing is known to be active.
  }
  return values;
}
