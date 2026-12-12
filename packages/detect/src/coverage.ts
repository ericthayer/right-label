/** How much of the page's painted colour a set of role bindings controls. Pure. */
import type { ColorRole, RoleBinding, VariableBinding } from '@right-label/core';
import type { BindingInput } from './bindings.js';
import { opaqueHex } from './color-values.js';
import { entryArea } from './usage.js';

/** Bound variable keys: `name|scope` for every scope a (possibly collapsed) binding lists. */
function boundKeys(bindings: readonly VariableBinding[]): Set<string> {
  const keys = new Set<string>();
  for (const binding of bindings) {
    keys.add(`${binding.name}|${binding.scope}`);
    if (binding.hostScope !== undefined) keys.add(`${binding.name}|${binding.hostScope}`);
    if (binding.scope.includes(', ')) for (const scope of binding.scope.split(', ')) keys.add(`${binding.name}|${scope}`);
  }
  return keys;
}

/**
 * Share of sampled coloured area the map controls, 0..1: area painted in a
 * colour that a bound variable carries or that sits in a role's literals.
 * A role known only by its source (nothing to re-declare or rewrite) adds nothing.
 */
export function computeCoverage(roles: Partial<Record<ColorRole, RoleBinding>>, input: BindingInput): number {
  const hexes = new Set<string>();
  const bindings: VariableBinding[] = [];
  for (const binding of Object.values(roles)) {
    for (const literal of binding.literals) hexes.add(opaqueHex(literal));
    bindings.push(...binding.variables, ...(binding.foregroundVariables ?? []));
  }
  const bound = boundKeys(bindings);
  for (const variable of input.variables) {
    if (bound.has(`${variable.name}|${variable.scope}`)) hexes.add(opaqueHex(variable.hex));
  }
  for (const split of input.splitColors ?? []) {
    if (bound.has(`${split.parts.h.name}|${split.scope}`)) hexes.add(opaqueHex(split.hex));
  }
  let total = 0;
  let covered = 0;
  for (const entry of input.usage.entries.values()) {
    const area = entryArea(entry);
    total += area;
    if (hexes.has(opaqueHex(entry.hex))) covered += area;
  }
  return total > 0 ? Math.round((covered / total) * 1000) / 1000 : 0;
}
