/**
 * Minimal CSS text reader for stylesheets the CSSOM will not expose
 * (cross-origin without CORS). Tolerant by design: malformed input yields
 * fewer rules, never an exception. Pure.
 */
import type { Declaration, RuleRecord } from './model.js';

export interface ParsedSheet {
  readonly rules: readonly RuleRecord[];
  /** URLs of `@import` statements, as authored. */
  readonly imports: readonly string[];
}

export interface ParseCssOptions {
  readonly maxRules?: number;
  /** Decides whether an `@media`/`@supports` block applies now. Default: all apply. */
  readonly isActive?: (kind: 'media' | 'supports', condition: string) => boolean;
}

const GROUPING = new Set(['media', 'supports', 'layer', 'container', 'scope', 'document', 'starting-style']);

interface State {
  readonly rules: RuleRecord[];
  readonly imports: string[];
  readonly maxRules: number;
  readonly isActive: (kind: 'media' | 'supports', condition: string) => boolean;
}

/** Scans to the next `;`, `{` or `}` at nesting depth zero, skipping strings and parentheses. */
function scan(text: string, start: number): { end: number; stop: string } {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
    } else if (ch === '\\') {
      i++;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (ch === ';' || ch === '{' || ch === '}')) {
      return { end: i, stop: ch };
    }
  }
  return { end: text.length, stop: '' };
}

function skipString(text: string, open: number): number {
  const quote = text[open];
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === quote) return i;
  }
  return text.length;
}

/** Index of the `}` closing the block opened at `open`. */
function blockEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") i = skipString(text, i);
    else if (ch === '\\') i++;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i;
  }
  return text.length;
}

export function parseDeclaration(text: string): Declaration | null {
  const colon = text.indexOf(':');
  if (colon <= 0) return null;
  const rawName = text.slice(0, colon).trim();
  const value = text.slice(colon + 1).replace(/!\s*important\s*$/i, '').trim();
  if (!/^-{0,2}[a-z_][\w-]*$/i.test(rawName) || value === '') return null;
  return { property: rawName.startsWith('--') ? rawName : rawName.toLowerCase(), value };
}

function importUrl(prelude: string): string | null {
  const m = /^@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s)"';]+))/i.exec(prelude);
  return m ? (m[1] ?? m[2] ?? m[3] ?? null) : null;
}

function nestSelector(parent: string | null, selector: string): string {
  if (parent === null) return selector;
  return selector.includes('&') ? selector.replaceAll('&', parent) : `${parent} ${selector}`;
}

/**
 * Reads a list of rules and, inside a style rule, its declarations.
 * `selector` is the enclosing style rule, or null at stylesheet level.
 */
function parseList(text: string, selector: string | null, inactive: boolean, state: State, depth: number): void {
  const declarations: Declaration[] = [];
  let i = 0;
  while (i < text.length && state.rules.length < state.maxRules) {
    const { end, stop } = scan(text, i);
    const prelude = text.slice(i, end).trim().replace(/\s+/g, ' ');
    if (stop !== '{') {
      if (prelude.toLowerCase().startsWith('@import')) {
        const url = importUrl(prelude);
        if (url !== null) state.imports.push(url);
      } else if (selector !== null && !prelude.startsWith('@')) {
        const declaration = parseDeclaration(prelude);
        if (declaration) declarations.push(declaration);
      }
      i = end + 1;
      continue;
    }
    const close = blockEnd(text, end);
    const body = text.slice(end + 1, close);
    i = close + 1;
    if (depth > 12) continue;
    if (prelude.startsWith('@')) {
      const m = /^@([\w-]+)\s*(.*)$/.exec(prelude);
      const kind = (m?.[1] ?? '').toLowerCase();
      if (!GROUPING.has(kind)) continue;
      const condition = m?.[2] ?? '';
      const applies = kind === 'media' || kind === 'supports' ? safeActive(state, kind, condition) : true;
      parseList(body, selector, inactive || !applies, state, depth + 1);
    } else if (prelude !== '') {
      parseList(body, nestSelector(selector, prelude), inactive, state, depth + 1);
    }
  }
  if (selector !== null && declarations.length > 0) {
    state.rules.push(inactive ? { selector, declarations, inactive } : { selector, declarations });
  }
}

function safeActive(state: State, kind: 'media' | 'supports', condition: string): boolean {
  try {
    return state.isActive(kind, condition);
  } catch {
    return true;
  }
}

export function parseCssText(text: string, options: ParseCssOptions = {}): ParsedSheet {
  const state: State = {
    rules: [],
    imports: [],
    maxRules: options.maxRules ?? 20000,
    isActive: options.isActive ?? ((): boolean => true),
  };
  try {
    parseList(text.replace(/\/\*[\s\S]*?\*\//g, ' '), null, false, state, 0);
  } catch {
    // Keep whatever was read before the malformed part.
  }
  return { rules: state.rules, imports: state.imports };
}
