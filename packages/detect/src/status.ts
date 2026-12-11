/**
 * Evidence that a colour means a status (danger, warning, success, info)
 * rather than the brand. Pure.
 *
 * The rule is about semantics, not hue: a red variable that only ever
 * appears as a hue near the brand's may join the brand's ramp, but one the
 * host itself marks as status (its name, its scope `.btn-danger`, or a
 * `--danger` alias pointing at it) never does, whatever the brand's hue. The
 * one exception is the role's own source colour: when the brand genuinely is
 * that red, it stays. Literals need no such rule here: the runtime never
 * rewrites a colour inside a status rule.
 */
import { isStatusName, isStatusSelector } from '@right-label/core';
import type { DiscoveredVariable } from './model.js';
import { classifyName } from './name-hints.js';

export { isStatusName, isStatusSelector };

/** The variable a pure alias points at: `var(--x)` or `var(--x, fallback)`. */
export function aliasTarget(value: string): string | null {
  return /^\s*var\(\s*(--[\w-]+)\s*[,)]/i.exec(value)?.[1] ?? null;
}

/** The roles a variable's name or scope gives it: status, brand, or neither. */
function marks(variable: DiscoveredVariable): { status: boolean; brand: boolean } {
  const status = isStatusName(variable.name) || isStatusSelector(variable.scope);
  const hint = status ? null : classifyName(variable.name);
  return { status, brand: hint !== null && (hint.role === 'primary' || hint.role === 'secondary' || hint.role === 'accent') };
}

/**
 * Palette variables that only status variables point at: Shoelace's
 * `--sl-color-danger-600: var(--sl-color-red-600)` makes `--sl-color-red-*`
 * the danger scale, so re-declaring them for a brand role would recolour
 * every danger button. Followed through alias chains. A palette step that a
 * brand-named variable points at too (`--primary: var(--red-600)` on a red
 * brand) is the brand's, and is not returned.
 */
export function statusAliasTargets(variables: readonly DiscoveredVariable[]): Set<string> {
  // Name -> every alias target it is declared with, in any scope.
  const targets = new Map<string, Set<string>>();
  const plain = new Set<string>();
  for (const variable of variables) {
    const target = variable.alias ? aliasTarget(variable.value) : null;
    if (target === null) {
      plain.add(variable.name);
      continue;
    }
    const set = targets.get(variable.name) ?? new Set<string>();
    set.add(target);
    targets.set(variable.name, set);
  }
  // A chain is followed only through names that point at one place in every scope: Chakra's
  // `--chakra-colors-color-palette-600` is red under `[aria-invalid]` and purple elsewhere.
  const next = (name: string): string | null => {
    const set = targets.get(name);
    return set && set.size === 1 && !plain.has(name) ? ([...set][0] ?? null) : null;
  };
  const chain = (start: string, into: Set<string>): void => {
    let name: string | null = start;
    for (let depth = 0; name !== null && depth < 8 && !into.has(name); depth++) {
      into.add(name);
      name = next(name);
    }
  };
  const status = new Set<string>();
  const brand = new Set<string>();
  for (const variable of variables) {
    const target = variable.alias ? aliasTarget(variable.value) : null;
    if (target === null) continue;
    const { status: isStatus, brand: isBrand } = marks(variable);
    if (isStatus) chain(target, status);
    else if (isBrand) {
      brand.add(variable.name);
      chain(target, brand);
    }
  }
  for (const name of brand) status.delete(name);
  return status;
}

/** True when a variable carries a status colour: its name or scope says so, or only status aliases point at it. */
export function isStatusVariable(variable: DiscoveredVariable, targets: ReadonlySet<string>): boolean {
  return isStatusName(variable.name) || isStatusSelector(variable.scope) || targets.has(variable.name);
}

/**
 * Hexes a status variable carries. A literal shared by status and other
 * rules needs no exclusion: the runtime never rewrites colours inside a
 * status rule (`.ui.positive` keeps its green when `.ui.green` is themed).
 */
export function statusVariableHexes(variables: readonly DiscoveredVariable[]): Set<string> {
  const targets = statusAliasTargets(variables);
  const set = new Set<string>();
  for (const variable of variables) if (isStatusVariable(variable, targets)) set.add(variable.hex);
  return set;
}
