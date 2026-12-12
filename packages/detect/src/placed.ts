/** Places a grey brand role's variables on the rules that paint it as a background. Pure. */
import type { VariableBinding } from '@right-label/core';
import { bindingValue, MAX_BINDINGS_PER_ROLE } from './collapse.js';
import type { DiscoveredVariable, RuleRecord } from './model.js';
import { aliasTarget } from './status.js';

const BACKGROUND = /^background(?:-color)?$/i;
const VAR_REFERENCE = /var\(\s*(--[\w-]+)/g;

export interface PlacedBindings {
  readonly bindings: readonly VariableBinding[];
  /** The role's foreground variables, placed on every selector a background binding went to. */
  readonly foregrounds: readonly VariableBinding[];
  /** Placed bindings left out by the per-role cap. */
  readonly dropped: number;
}

/** The declaration of each name that applies to the page now: active, then document-wide, then the first seen. */
function appliedDeclarations(variables: readonly DiscoveredVariable[]): Map<string, DiscoveredVariable> {
  const rank = (variable: DiscoveredVariable): number => (variable.active ? 2 : variable.baseScope && !variable.inactive ? 1 : 0);
  const out = new Map<string, DiscoveredVariable>();
  for (const variable of variables) {
    const current = out.get(variable.name);
    if (!current || rank(variable) > rank(current)) out.set(variable.name, variable);
  }
  return out;
}

/**
 * Names that alias a bound name in every scope they are declared in
 * (`--color-primary: var(--primary)`), followed through chains. A name that
 * points elsewhere in some scope is left out.
 */
function aliasesOf(bound: ReadonlySet<string>, variables: readonly DiscoveredVariable[]): Set<string> {
  const targets = new Map<string, Set<string | null>>();
  for (const variable of variables) {
    const set = targets.get(variable.name) ?? new Set<string | null>();
    set.add(variable.alias ? aliasTarget(variable.value) : null);
    targets.set(variable.name, set);
  }
  const known = new Set(bound);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [name, set] of targets) {
      if (known.has(name)) continue;
      if ([...set].every((target) => target !== null && known.has(target))) {
        known.add(name);
        changed = true;
      }
    }
  }
  for (const name of bound) known.delete(name);
  return known;
}

/**
 * A grey primary (shadcn's black `--primary`) is also the colour of headings,
 * active nav text, chart strokes and icons: re-declaring it where the host
 * declares it turns those neutrals into the brand. Instead, the role's
 * variables are re-declared on the selectors of the rules that paint them as
 * a background (`.bg-primary { background-color: var(--primary) }`), so only
 * the elements the host fills with the role, and what they contain, take the
 * new colour. The role's foreground variables go to the same selectors, so
 * text on a background left alone keeps its contrast. Each binding keeps the value the host declares for the name
 * and, as `hostScope`, where it declares it. Aliases of a bound name
 * (`--color-primary: var(--primary)`) are placed the same way, since they
 * resolve where they are declared. Rules in inactive `@media` blocks count:
 * the overrides must hold when they apply.
 */
export function placeOnBackgrounds(
  bound: readonly DiscoveredVariable[],
  foregrounds: readonly DiscoveredVariable[],
  variables: readonly DiscoveredVariable[],
  rules: readonly RuleRecord[],
  max = MAX_BINDINGS_PER_ROLE,
): PlacedBindings {
  const applied = appliedDeclarations(bound);
  const aliases = aliasesOf(new Set(applied.keys()), variables);
  const aliasDeclarations = appliedDeclarations(variables.filter((variable) => aliases.has(variable.name)));
  const placed = new Map<string, VariableBinding>();
  let dropped = 0;
  for (const rule of rules) {
    for (const declaration of rule.declarations) {
      if (!BACKGROUND.test(declaration.property)) continue;
      for (const match of declaration.value.matchAll(VAR_REFERENCE)) {
        const name = match[1] ?? '';
        const host = applied.get(name) ?? aliasDeclarations.get(name);
        const key = `${name}|${rule.selector}`;
        if (!host || placed.has(key)) continue;
        if (placed.size >= max) {
          dropped++;
          continue;
        }
        placed.set(key, { name, scope: rule.selector, value: bindingValue(host), hostScope: host.scope });
      }
    }
  }
  const bindings = [...placed.values()];
  const onTop = [...appliedDeclarations(foregrounds).values()];
  const scopes = [...new Set(bindings.map((binding) => binding.scope))];
  const placedForegrounds: VariableBinding[] = [];
  for (const scope of scopes) {
    for (const host of onTop) {
      if (placedForegrounds.length >= max) dropped++;
      else placedForegrounds.push({ name: host.name, scope, value: bindingValue(host), hostScope: host.scope });
    }
  }
  return { bindings, foregrounds: placedForegrounds, dropped };
}

