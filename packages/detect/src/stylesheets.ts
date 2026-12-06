/** Reads every reachable style rule of a document into plain records. DOM, read-only. */
import { parseCssText } from './css-text.js';
import type { Declaration, RuleRecord } from './model.js';
import { isRelevantProperty } from './properties.js';
import { yieldToMain } from './scheduler.js';

export interface StylesheetOptions {
  readonly fetchStylesheet?: (href: string) => Promise<string>;
}

export interface CollectedRules {
  readonly rules: readonly RuleRecord[];
  /** Stylesheets seen, including imported ones. */
  readonly sheets: number;
  /** Stylesheets that could not be read (cross-origin, no fetcher or fetch failed). */
  readonly unreadableSheets: number;
  /** True when the rule budget ran out before every sheet was read. */
  readonly truncated: boolean;
}

const MAX_RULES = 60000;
const MAX_DECLARATIONS = 400;
const MAX_IMPORT_DEPTH = 4;
const YIELD_EVERY = 1500;
const CSS_STYLE_RULE = 1;

interface Walk {
  readonly rules: RuleRecord[];
  readonly view: Window | null;
  readonly fetchStylesheet: ((href: string) => Promise<string>) | undefined;
  readonly seen: Set<unknown>;
  readonly fetched: Set<string>;
  sheets: number;
  unreadable: number;
  sinceYield: number;
}

/** The CSSOM members this walker touches, all optional so any rule object fits. */
interface RuleLike {
  readonly type?: number;
  readonly selectorText?: string;
  readonly style?: CSSStyleDeclaration;
  readonly cssRules?: CSSRuleList;
  readonly styleSheet?: CSSStyleSheet | null;
  readonly href?: string;
  readonly media?: MediaList;
  readonly conditionText?: string;
  readonly findRule?: unknown;
}

function mediaMatches(walk: Walk, query: string): boolean {
  const text = query.trim();
  if (text === '' || text === 'all') return true;
  try {
    return walk.view?.matchMedia ? walk.view.matchMedia(text).matches : true;
  } catch {
    return true;
  }
}

function supportsMatches(condition: string): boolean {
  try {
    return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' ? CSS.supports(condition) : true;
  } catch {
    return true;
  }
}

function readDeclarations(style: CSSStyleDeclaration): Declaration[] {
  const declarations: Declaration[] = [];
  const count = Math.min(style.length, MAX_DECLARATIONS);
  for (let i = 0; i < count; i++) {
    const property = style.item(i);
    if (!property || !isRelevantProperty(property)) continue;
    const value = style.getPropertyValue(property).trim();
    if (value !== '') declarations.push({ property, value });
  }
  return declarations;
}

/** Whether a grouping rule applies now. Non-conditional groups (`@layer`) always do. */
function groupApplies(walk: Walk, rule: RuleLike): boolean {
  const name = (rule as object).constructor?.name ?? '';
  if (rule.media && typeof rule.media.mediaText === 'string' && !name.includes('Import')) {
    return mediaMatches(walk, rule.media.mediaText);
  }
  if (name.includes('Supports') && typeof rule.conditionText === 'string') {
    return supportsMatches(rule.conditionText);
  }
  return true;
}

async function walkRules(walk: Walk, list: CSSRuleList, inactive: boolean, depth: number): Promise<void> {
  for (let i = 0; i < list.length && walk.rules.length < MAX_RULES; i++) {
    const rule = list[i] as RuleLike | undefined;
    if (!rule) continue;
    if (++walk.sinceYield >= YIELD_EVERY) {
      walk.sinceYield = 0;
      await yieldToMain();
    }
    try {
      const isStyle =
        typeof rule.selectorText === 'string' && rule.style && (rule.type ?? CSS_STYLE_RULE) === CSS_STYLE_RULE;
      if (isStyle && rule.style) {
        const declarations = readDeclarations(rule.style);
        if (declarations.length > 0) {
          const selector = (rule.selectorText ?? '').replace(/\s+/g, ' ').trim();
          walk.rules.push(inactive ? { selector, declarations, inactive } : { selector, declarations });
        }
      }
      if (rule.styleSheet) {
        const applies = rule.media ? mediaMatches(walk, rule.media.mediaText) : true;
        await walkSheet(walk, rule.styleSheet, inactive || !applies, depth + 1);
      } else if (rule.cssRules && rule.findRule === undefined && depth < 16) {
        const applies = isStyle ? true : groupApplies(walk, rule);
        await walkRules(walk, rule.cssRules, inactive || !applies, depth + 1);
      }
    } catch {
      // One unreadable rule must not stop the walk.
    }
  }
}

function resolveUrl(url: string, base: string): string | null {
  try {
    return new URL(url, base).href;
  } catch {
    return null;
  }
}

/** Reads a stylesheet the CSSOM refuses to expose, through the caller's fetcher. */
async function walkFetched(walk: Walk, href: string, inactive: boolean, depth: number): Promise<boolean> {
  if (!walk.fetchStylesheet || walk.fetched.has(href) || depth > MAX_IMPORT_DEPTH) return false;
  walk.fetched.add(href);
  let text: string;
  try {
    text = await walk.fetchStylesheet(href);
  } catch {
    return false;
  }
  if (typeof text !== 'string') return false;
  const parsed = parseCssText(text, {
    maxRules: MAX_RULES - walk.rules.length,
    isActive: (kind, condition) => (kind === 'media' ? mediaMatches(walk, condition) : supportsMatches(condition)),
  });
  for (const rule of parsed.rules) {
    const declarations = rule.declarations.filter((d) => isRelevantProperty(d.property));
    if (declarations.length === 0) continue;
    const off = inactive || rule.inactive === true;
    walk.rules.push(off ? { selector: rule.selector, declarations, inactive: true } : { selector: rule.selector, declarations });
  }
  await yieldToMain();
  for (const imported of parsed.imports) {
    const url = resolveUrl(imported, href);
    if (url === null) continue;
    walk.sheets++;
    if (!(await walkFetched(walk, url, inactive, depth + 1))) walk.unreadable++;
  }
  return true;
}

async function walkSheet(walk: Walk, sheet: CSSStyleSheet, inactive: boolean, depth: number): Promise<void> {
  if (walk.seen.has(sheet) || depth > MAX_IMPORT_DEPTH || walk.rules.length >= MAX_RULES) return;
  walk.seen.add(sheet);
  walk.sheets++;
  let off = inactive;
  try {
    if (sheet.disabled) return;
    const media = sheet.media?.mediaText ?? '';
    if (media !== '' && !mediaMatches(walk, media)) off = true;
  } catch {
    // Fall through and try to read the rules anyway.
  }
  let list: CSSRuleList;
  try {
    list = sheet.cssRules;
  } catch {
    // SecurityError: cross-origin sheet served without CORS.
    const href = typeof sheet.href === 'string' ? sheet.href : null;
    if (href === null || !(await walkFetched(walk, href, off, depth))) walk.unreadable++;
    return;
  }
  if (list) await walkRules(walk, list, off, depth);
}

function sheetsOf(owner: DocumentOrShadowRoot): CSSStyleSheet[] {
  const sheets: CSSStyleSheet[] = [];
  try {
    for (const sheet of Array.from(owner.styleSheets ?? [])) sheets.push(sheet);
    for (const sheet of Array.from(owner.adoptedStyleSheets ?? [])) sheets.push(sheet);
  } catch {
    // A document without CSSOM support has no rules to offer.
  }
  return sheets;
}

/**
 * Collects style rules from the document's stylesheets and adopted
 * stylesheets, plus those of the given open shadow roots.
 */
export async function collectRules(
  root: Document,
  options: StylesheetOptions = {},
  shadowRoots: readonly ShadowRoot[] = [],
): Promise<CollectedRules> {
  const walk: Walk = {
    rules: [],
    view: root.defaultView,
    fetchStylesheet: options.fetchStylesheet,
    seen: new Set(),
    fetched: new Set(),
    sheets: 0,
    unreadable: 0,
    sinceYield: 0,
  };
  const owners: DocumentOrShadowRoot[] = [root, ...shadowRoots];
  for (const owner of owners) {
    for (const sheet of sheetsOf(owner)) {
      try {
        await walkSheet(walk, sheet, false, 0);
      } catch {
        walk.unreadable++;
      }
    }
  }
  return {
    rules: walk.rules,
    sheets: walk.sheets,
    unreadableSheets: walk.unreadable,
    truncated: walk.rules.length >= MAX_RULES,
  };
}
