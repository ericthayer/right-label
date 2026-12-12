/**
 * Runs in the page (bundled by scripts/build-page.mjs). Read-only: answers
 * what `check` needs to know about the pinned map's variables and logo
 * selectors, and lists every colour the page declares or paints.
 */
import { COLOR_PROPERTIES, HEADER_LANDMARK } from '@right-label/core';
import { colorsIn } from '../colors.js';
import type { PageProbe, ProbeRequest, SlotObservation, VariableObservation } from '../types.js';

const MAX_RULES = 200_000;
const MAX_DEPTH = 16;
const MAX_ELEMENTS = 4000;

export type FetchText = (href: string) => Promise<string>;

interface Walk {
  readonly wanted: Map<string, string[]>;
  readonly colors: Set<string>;
  readonly fetchText: FetchText | undefined;
  readonly seen: Set<CSSStyleSheet>;
  /** Hrefs already fetched through the bridge. */
  readonly fetched: Set<string>;
  rules: number;
  unreadable: number;
}

const key = (name: string, scope: string): string => `${name}\u0000${scope}`;
const normalize = (selector: string): string => selector.replace(/\s+/g, ' ').trim();

/** Splits a selector list on top-level commas. */
function selectorList(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const char = selector[i];
    if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === ',' && depth === 0) {
      parts.push(selector.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(selector.slice(start).trim());
  return parts;
}

function visitStyle(walk: Walk, selector: string, style: CSSStyleDeclaration): void {
  const normalized = normalize(selector);
  const scopes = [normalized, ...selectorList(normalized)];
  for (let i = 0; i < style.length; i++) {
    const property = style.item(i);
    const value = style.getPropertyValue(property);
    if (property.startsWith('--')) {
      for (const scope of new Set(scopes)) walk.wanted.get(key(property, scope))?.push(value.trim());
    } else if (!(COLOR_PROPERTIES as readonly string[]).includes(property)) {
      continue;
    }
    for (const color of colorsIn(value)) walk.colors.add(color);
  }
}

function rulesOf(sheet: CSSStyleSheet): CSSRuleList | null {
  try {
    return sheet.cssRules;
  } catch {
    return null;
  }
}

async function walkRules(walk: Walk, list: CSSRuleList, depth: number): Promise<void> {
  if (depth > MAX_DEPTH) return;
  for (const rule of Array.from(list)) {
    if (++walk.rules > MAX_RULES) return;
    if ('selectorText' in rule && 'style' in rule && typeof rule.selectorText === 'string') {
      visitStyle(walk, rule.selectorText, rule.style as CSSStyleDeclaration);
    }
    const { styleSheet, cssRules } = rule as { styleSheet?: CSSStyleSheet | null; cssRules?: CSSRuleList };
    if (styleSheet) await walkSheet(walk, styleSheet, depth + 1);
    if (cssRules && typeof cssRules.length === 'number') await walkRules(walk, cssRules, depth + 1);
  }
}

async function walkSheet(walk: Walk, sheet: CSSStyleSheet, depth: number): Promise<void> {
  if (walk.seen.has(sheet)) return;
  walk.seen.add(sheet);
  const rules = rulesOf(sheet);
  if (rules) return walkRules(walk, rules, depth);
  // Cross-origin without CORS: read a copy fetched from Node, as detect does.
  const View = sheet.ownerNode?.ownerDocument?.defaultView?.CSSStyleSheet;
  if (!sheet.href || !View || !(await walkFetched(walk, sheet.href, View, depth))) walk.unreadable++;
}

const IMPORT = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi;

/**
 * Parses a fetched copy. `replaceSync` drops `@import`, so imported sheets are
 * fetched and walked first, in order. False when the sheet itself is unavailable.
 */
async function walkFetched(walk: Walk, href: string, View: typeof CSSStyleSheet, depth: number): Promise<boolean> {
  if (!walk.fetchText || depth > MAX_DEPTH) return false;
  if (walk.fetched.has(href)) return true;
  walk.fetched.add(href);
  let text: string;
  try {
    text = await walk.fetchText(href);
  } catch {
    return false;
  }
  for (const [, target] of text.matchAll(IMPORT)) {
    let url: string;
    try {
      url = new URL(target ?? '', href).href;
    } catch {
      continue;
    }
    if (!(await walkFetched(walk, url, View, depth + 1))) walk.unreadable++;
  }
  try {
    const copy = new View();
    copy.replaceSync(text);
    await walkRules(walk, copy.cssRules, depth);
    return true;
  } catch {
    return false;
  }
}

/** The colour the page paints behind everything: the first opaque html/body background, else the white canvas. */
function canvasColor(root: Document): string {
  const view = root.defaultView;
  for (const element of [root.body, root.documentElement]) {
    if (!element || !view) continue;
    const [color] = colorsIn(view.getComputedStyle(element).backgroundColor);
    if (color && !/^#[0-9a-f]{6}00$/.test(color)) return color;
  }
  return '#ffffff';
}

function observeSlot(root: Document, selector: string): SlotObservation {
  let elements: Element[];
  try {
    elements = Array.from(root.querySelectorAll(selector));
  } catch {
    return { selector, matches: -1, inHeader: 0, width: null, height: null };
  }
  const only = elements.length === 1 ? elements[0] : undefined;
  const box = only?.getBoundingClientRect();
  const sized = box !== undefined && (box.width > 0 || box.height > 0);
  return {
    selector,
    matches: elements.length,
    inHeader: elements.filter((element) => !!element.parentElement?.closest(HEADER_LANDMARK)).length,
    width: sized ? Math.round(box.width) : null,
    height: sized ? Math.round(box.height) : null,
  };
}

function paintedColors(root: Document, into: Set<string>): void {
  const view = root.defaultView;
  if (!view) return;
  const elements = Array.from(root.querySelectorAll('body, body *'));
  const step = Math.max(1, Math.ceil(elements.length / MAX_ELEMENTS));
  for (let i = 0; i < elements.length; i += step) {
    const element = elements[i];
    if (!element) continue;
    const style = view.getComputedStyle(element);
    for (const property of COLOR_PROPERTIES) {
      for (const color of colorsIn(style.getPropertyValue(property))) into.add(color);
    }
  }
}

/** Observes the page for `check`. Never rejects. */
export async function probePage(root: Document, request: ProbeRequest, fetchText?: FetchText): Promise<PageProbe> {
  const wanted = new Map<string, string[]>();
  // A binding detect collapsed onto a selector list (`.btn-primary, .btn-outline-primary`) is declared
  // in each of those rules on its own: every part of the list is looked for too.
  const parts = (scope: string): string[] => [...new Set([normalize(scope), ...selectorList(normalize(scope))])];
  for (const { name, scope } of request.variables) for (const part of parts(scope)) wanted.set(key(name, part), []);
  const walk: Walk = { wanted, colors: new Set(), fetchText, seen: new Set(), fetched: new Set(), rules: 0, unreadable: 0 };
  try {
    const sheets = [...Array.from(root.styleSheets), ...(root.adoptedStyleSheets ?? [])];
    for (const sheet of sheets) await walkSheet(walk, sheet, 0);
    const inline = root.documentElement as HTMLElement | null;
    if (inline?.style) visitStyle(walk, ':root', inline.style);
    paintedColors(root, walk.colors);
    walk.colors.add(canvasColor(root));
  } catch {
    // Report what was seen so far.
  }
  const variables: VariableObservation[] = request.variables.map(({ name, scope }) => ({
    name,
    scope,
    values: [...new Set(parts(scope).flatMap((part) => wanted.get(key(name, part)) ?? []))],
  }));
  return {
    variables,
    slots: request.selectors.map((selector) => observeSlot(root, selector)),
    colors: [...walk.colors].sort(),
    unreadableStylesheets: walk.unreadable,
  };
}
