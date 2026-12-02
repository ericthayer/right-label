/**
 * Tier 2: reads the live CSSOM and builds override rules for hard-coded
 * colours. DOM read-only; everything it emits is browser-serialised text
 * (selectors, conditions, untouched values) or a colour built by `rewrite`.
 *
 * The walk mirrors `@right-label/detect`'s stylesheet walker but keeps what
 * that one drops (conditions, layers, priority, nesting), so it is separate.
 */
import { COLOR_PROPERTIES } from '@right-label/core';
import { rewriteValue, type Literals } from './rewrite.js';

/** The CSSOM members the walk touches, all optional so any rule object fits. */
export interface RuleLike {
  readonly cssText?: string;
  readonly selectorText?: string;
  readonly style?: StyleLike;
  readonly cssRules?: ArrayLike<RuleLike>;
  readonly styleSheet?: SheetLike | null;
  readonly media?: { readonly mediaText: string };
  readonly conditionText?: string;
  readonly name?: string;
  readonly layerName?: string | null;
  readonly start?: string | null;
  readonly end?: string | null;
}

export interface StyleLike {
  readonly length: number;
  item(index: number): string;
  getPropertyValue(property: string): string;
  getPropertyPriority(property: string): string;
}

export interface SheetLike {
  readonly href?: string | null;
  readonly disabled?: boolean;
  readonly media?: { readonly mediaText: string };
  readonly cssRules: ArrayLike<RuleLike>;
}

export interface OverrideOptions {
  /** Base for relative `url()`s of sheets without an `href`. */
  readonly baseUrl: string;
  /** True for sheets that must not be read (the injected theme sheet). */
  readonly skip?: (sheet: SheetLike) => boolean;
  /** Stand-in for a sheet whose `cssRules` throws (cross-origin), by href. */
  readonly fallback?: (href: string) => SheetLike | null | undefined;
}

const PROPERTIES: ReadonlySet<string> = new Set(COLOR_PROPERTIES);
const MAX_RULES = 100000;
const MAX_DEPTH = 16;
const URL_TOKEN = /url\(\s*(?:"([^"\\]*)"|'([^'\\]*)'|([^)\s"'\\]*))\s*\)/gi;

interface Walk {
  readonly literals: Literals;
  readonly options: OverrideOptions;
  readonly out: string[];
  /** Properties rewritten at least once; later declarations of them are re-emitted. */
  readonly touched: Set<string>;
  readonly seen: Set<unknown>;
  readonly cache: Map<string, string | null>;
  budget: number;
}

function kindOf(rule: RuleLike): string {
  const tag = Object.prototype.toString.call(rule).slice(8, -1);
  return tag === 'Object' ? ((rule as object).constructor?.name ?? '') : tag;
}

/** Quotes text for a CSS string or `url("…")`. */
export function cssString(text: string): string {
  const body = text.replace(/[\u0000-\u001f\u007f"\\]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `);
  return `"${body}"`;
}

/** Makes relative `url()`s absolute, since the override lives in another sheet. */
export function absolutizeUrls(value: string, base: string): string {
  return value.replace(URL_TOKEN, (whole, a?: string, b?: string, c?: string) => {
    const url = a ?? b ?? c ?? '';
    if (url === '' || url[0] === '#' || /^data:/i.test(url)) return whole;
    try {
      return `url(${cssString(new URL(url, base).href)})`;
    } catch {
      return whole;
    }
  });
}

function rewrite(walk: Walk, value: string): string | null {
  let themed = walk.cache.get(value);
  if (themed === undefined) {
    themed = rewriteValue(value, walk.literals);
    if (walk.cache.size > 5000) walk.cache.clear();
    walk.cache.set(value, themed);
  }
  return themed;
}

function emit(walk: Walk, selector: string, style: StyleLike, wraps: readonly string[], base: string): void {
  let body = '';
  for (let i = 0; i < style.length; i++) {
    const property = style.item(i);
    if (!PROPERTIES.has(property)) continue;
    const value = style.getPropertyValue(property);
    // Empty: a longhand of a shorthand that holds var(); only the cascade knows it.
    if (value === '') continue;
    let themed = rewrite(walk, value);
    if (themed !== null) walk.touched.add(property);
    // An override moves a declaration to the end of the cascade. Re-emitting the
    // host's later declarations of the same property keeps their relative order.
    else if (walk.touched.has(property)) themed = value;
    else continue;
    if (themed.includes('url(')) themed = absolutizeUrls(themed, base);
    body += `${property}:${themed}${style.getPropertyPriority(property) === 'important' ? '!important' : ''};`;
  }
  if (body === '') return;
  const open = wraps.map((wrap) => `${wrap}{`).join('');
  walk.out.push(`${open}${selector}{${body}}${'}'.repeat(wraps.length)}`);
}

function withMedia(wraps: readonly string[], media: { readonly mediaText: string } | undefined): readonly string[] {
  const text = (media?.mediaText ?? '').trim();
  return text === '' || text === 'all' ? wraps : [...wraps, `@media ${text}`];
}

/** The at-rule prelude to repeat around overrides, '' for none, null to skip the group. */
function preludeOf(kind: string, rule: RuleLike): string | null {
  const condition = rule.conditionText ?? '';
  switch (kind) {
    case 'CSSMediaRule':
      return `@media ${rule.media?.mediaText ?? condition}`;
    case 'CSSSupportsRule':
      return `@supports ${condition}`;
    case 'CSSContainerRule':
      return `@container ${condition}`;
    case 'CSSLayerBlockRule':
      // A named layer is re-entered so the host's layer order still decides.
      // An anonymous layer cannot be re-entered; its overrides go unlayered.
      return rule.name ? `@layer ${rule.name}` : '';
    case 'CSSScopeRule':
      return `@scope${rule.start ? ` (${rule.start})` : ''}${rule.end ? ` to (${rule.end})` : ''}`;
    default:
      // @keyframes, @font-face, @starting-style, @page: never rewritten.
      return null;
  }
}

function walkRules(
  walk: Walk,
  list: ArrayLike<RuleLike>,
  wraps: readonly string[],
  base: string,
  depth: number,
): void {
  for (let i = 0; i < list.length && walk.budget > 0; i++) {
    const rule = list[i];
    if (!rule) continue;
    walk.budget--;
    try {
      const kind = kindOf(rule);
      if (rule.style && (typeof rule.selectorText === 'string' || kind === 'CSSNestedDeclarations')) {
        const selector = rule.selectorText ?? '&';
        emit(walk, selector, rule.style, wraps, base);
        if (rule.cssRules?.length && depth < MAX_DEPTH) {
          walkRules(walk, rule.cssRules, [...wraps, selector], base, depth + 1);
        }
      } else if (kind === 'CSSImportRule') {
        const layered = rule.layerName ? [...wraps, `@layer ${rule.layerName}`] : wraps;
        if (rule.styleSheet) walkSheet(walk, rule.styleSheet, withMedia(layered, rule.media), depth + 1);
      } else if (rule.cssRules && depth < MAX_DEPTH) {
        const prelude = preludeOf(kind, rule);
        if (prelude !== null) {
          walkRules(walk, rule.cssRules, prelude === '' ? wraps : [...wraps, prelude], base, depth + 1);
        }
      }
    } catch {
      // One unreadable rule must not stop the walk.
    }
  }
}

function walkSheet(walk: Walk, sheet: SheetLike, wraps: readonly string[], depth: number): void {
  if (walk.seen.has(sheet) || depth > MAX_DEPTH || walk.options.skip?.(sheet) || sheet.disabled) return;
  walk.seen.add(sheet);
  const href = typeof sheet.href === 'string' && sheet.href !== '' ? sheet.href : null;
  let list: ArrayLike<RuleLike> | undefined;
  try {
    list = sheet.cssRules;
  } catch {
    // SecurityError: cross-origin without CORS. Use the fetched copy, if any.
    list = href === null ? undefined : walk.options.fallback?.(href)?.cssRules;
  }
  if (list) walkRules(walk, list, withMedia(wraps, sheet.media), href ?? walk.options.baseUrl, depth);
}

/**
 * Builds the tier 2 override stylesheet text for the given sheets, in cascade
 * order. Each rule keeps its selector and its @media/@supports/@container/
 * @scope/named-@layer wrappers; `!important` only where the host had it.
 */
export function buildOverrides(
  sheets: Iterable<SheetLike>,
  literals: Literals,
  options: OverrideOptions,
): string {
  const walk: Walk = {
    literals,
    options,
    out: [],
    touched: new Set(),
    seen: new Set(),
    cache: new Map(),
    budget: MAX_RULES,
  };
  if (Object.keys(literals).length === 0) return '';
  for (const sheet of sheets) {
    try {
      walkSheet(walk, sheet, [], 0);
    } catch {
      // An unreadable sheet is skipped.
    }
  }
  return walk.out.join('\n');
}
