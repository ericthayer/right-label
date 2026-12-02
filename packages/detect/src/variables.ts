/** Tier 1 and tier 2 discovery over plain rule records. Pure. */
import { closingParen, extractColors, parseCssColor, parseVariableColor } from './color-values.js';
import type {
  DiscoveredVariable,
  LiteralUse,
  ParsedColor,
  RawVariable,
  RulePairing,
  RuleRecord,
} from './model.js';
import { isBackgroundProperty, isColorBearingProperty, isCustomProperty } from './properties.js';

const MAX_VARIABLES = 20000;
const MAX_VALUE_LENGTH = 160;
const MAX_VAR_DEPTH = 6;
const BASE_SCOPE = /^(?::root|html|body|:host|\*)(?:(?:\[data-(?:bs-)?(?:theme|mode|color-scheme)=["']?light["']?\])|\.light)?$/i;
const SEMANTIC_SELECTOR = /error|danger|invalid|success|warning|destructive|alert|toast|notif|valid|badge-info|is-info|text-info|bg-info/i;

/** True for selectors that apply to the whole document in its default state. */
export function isBaseScope(scope: string): boolean {
  return scope.split(',').some((part) => BASE_SCOPE.test(part.trim()));
}

/** Every custom property declaration short enough to be a colour. */
export function collectRawVariables(rules: readonly RuleRecord[]): RawVariable[] {
  const found: RawVariable[] = [];
  for (const rule of rules) {
    for (const { property, value } of rule.declarations) {
      if (!isCustomProperty(property) || value.length > MAX_VALUE_LENGTH) continue;
      if (found.length >= MAX_VARIABLES) return found;
      found.push({ name: property, scope: rule.selector, value, inactive: rule.inactive === true });
    }
  }
  return found;
}

/** Substitutes `var()` references and reads colours, preferring the scope a value is used in. */
export class VariableResolver {
  private readonly byName = new Map<string, RawVariable[]>();

  constructor(raw: readonly RawVariable[]) {
    for (const variable of raw) {
      const list = this.byName.get(variable.name);
      if (list) list.push(variable);
      else this.byName.set(variable.name, [variable]);
    }
  }

  private lookup(name: string, scope: string): RawVariable | null {
    const list = this.byName.get(name);
    if (!list) return null;
    return (
      list.find((v) => v.scope === scope && !v.inactive) ??
      list.find((v) => isBaseScope(v.scope) && !v.inactive) ??
      list.find((v) => !v.inactive) ??
      list[0] ??
      null
    );
  }

  /** `value` with every `var()` replaced, or null when a reference cannot be resolved. */
  substitute(value: string, scope: string, depth = 0): string | null {
    let out = value;
    for (let guard = 0; guard < 8; guard++) {
      const start = out.search(/\bvar\(/i);
      if (start === -1) return out;
      if (depth >= MAX_VAR_DEPTH) return null;
      const end = closingParen(out, start + 3);
      const inner = out.slice(start + 4, end - 1);
      const comma = inner.indexOf(',');
      const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
      const fallback = comma === -1 ? null : inner.slice(comma + 1).trim();
      const target = this.lookup(name, scope);
      const replacement = target
        ? this.substitute(target.value, target.scope, depth + 1)
        : fallback === null
          ? null
          : this.substitute(fallback, scope, depth + 1);
      if (replacement === null) return null;
      out = out.slice(0, start) + replacement + out.slice(end);
    }
    return null;
  }

  /** The single colour a declaration value stands for, following variables. */
  resolveColor(value: string, scope: string, name = ''): ParsedColor | null {
    if (!/\bvar\(/i.test(value)) return parseVariableColor(value, name);
    const resolved = this.substitute(value, scope);
    return resolved === null ? null : parseVariableColor(resolved, name);
  }
}

/**
 * Keeps the variables whose value is a colour. `activeValues` maps a variable
 * name to the value the document root computes for it now.
 */
export function resolveVariables(
  raw: readonly RawVariable[],
  resolver: VariableResolver,
  activeValues: ReadonlyMap<string, string> = new Map(),
): DiscoveredVariable[] {
  const found: DiscoveredVariable[] = [];
  const seen = new Set<string>();
  for (const variable of raw) {
    const key = `${variable.name}|${variable.scope}|${variable.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const parsed = resolver.resolveColor(variable.value, variable.scope, variable.name);
    if (!parsed) continue;
    const computed = activeValues.get(variable.name);
    const current = computed === undefined ? null : parseVariableColor(computed, variable.name);
    found.push({
      ...variable,
      ...parsed,
      alias: /\bvar\(/i.test(variable.value),
      active: !variable.inactive && current !== null && current.hex === parsed.hex,
      baseScope: isBaseScope(variable.scope),
    });
  }
  return found;
}

export interface LiteralDiscovery {
  readonly literals: ReadonlyMap<string, LiteralUse>;
  readonly pairings: readonly RulePairing[];
}

/** Hard-coded colours in colour declarations, and background/text pairs set by one rule. */
export function discoverLiterals(rules: readonly RuleRecord[], resolver: VariableResolver): LiteralDiscovery {
  const counts = new Map<string, { parsed: ParsedColor; count: number; semantic: number }>();
  const pairings: RulePairing[] = [];
  for (const rule of rules) {
    const semantic = SEMANTIC_SELECTOR.test(rule.selector);
    let background: ParsedColor | null = null;
    let foreground: ParsedColor | null = null;
    for (const { property, value } of rule.declarations) {
      if (!isColorBearingProperty(property)) continue;
      const colors = extractColors(value);
      for (const parsed of colors) {
        const entry = counts.get(parsed.hex) ?? { parsed, count: 0, semantic: 0 };
        entry.count++;
        if (semantic) entry.semantic++;
        counts.set(parsed.hex, entry);
      }
      if (isBackgroundProperty(property) || property === 'color') {
        const single = colors.length === 1 ? (colors[0] ?? null) : resolveSingle(value, rule.selector, resolver);
        if (single && isBackgroundProperty(property)) background = single;
        else if (single) foreground = single;
      }
    }
    if (background && foreground && pairings.length < 5000) {
      pairings.push({ background: background.hex, foreground: foreground.hex });
    }
  }
  const literals = new Map<string, LiteralUse>();
  for (const [hex, entry] of counts) {
    literals.set(hex, { ...entry.parsed, count: entry.count, semanticOnly: entry.semantic === entry.count });
  }
  return { literals, pairings };
}

function resolveSingle(value: string, scope: string, resolver: VariableResolver): ParsedColor | null {
  if (!/\bvar\(/i.test(value)) return null;
  const resolved = resolver.substitute(value, scope);
  if (resolved === null) return null;
  return parseCssColor(resolved) ?? (extractColors(resolved).length === 1 ? (extractColors(resolved)[0] ?? null) : null);
}
