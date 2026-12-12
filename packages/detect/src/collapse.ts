/** Collapses identical declarations repeated across many scopes and bounds a role's list. Pure. */
import { parseVariableValue, type VariableBinding } from '@right-label/core';
import type { DiscoveredVariable } from './model.js';

/** Bindings kept per role after collapsing. */
export const MAX_BINDINGS_PER_ROLE = 400;
/** Longest selector list one collapsed binding may carry (core accepts scopes up to 512 characters). */
const MAX_SCOPE_LIST = 480;
/** Scopes collapse only when a declaration repeats in at least this many of them. */
const MIN_REPEATS = 2;
/**
 * Scopes safe to join into one selector list. A list rule is dropped whole
 * when one selector in it is invalid, so only plain compound selectors
 * (classes, ids, attributes, tags, combinators; no pseudo-classes, which may
 * be vendor-specific) are joined.
 */
const PLAIN_SCOPE = /^[\w\s.#>+~*[\]="'-]+$/;

export interface CollapsedBindings {
  readonly bindings: readonly VariableBinding[];
  /** Bindings left out by the per-role cap, after collapsing. */
  readonly dropped: number;
}

function chunk(scopes: readonly string[]): string[] {
  const lists: string[] = [];
  let current = '';
  for (const scope of scopes) {
    const next = current === '' ? scope : `${current}, ${scope}`;
    if (current !== '' && next.length > MAX_SCOPE_LIST) {
      lists.push(current);
      current = scope;
    } else {
      current = next;
    }
  }
  if (current !== '') lists.push(current);
  return lists;
}

/**
 * The value a binding carries: as authored when core can re-serialise it in
 * the same form, else the resolved static colour (an alias such as
 * `var(--p-surface-950)`, or `light-dark(...)`, which core cannot recolour).
 */
export function bindingValue(variable: DiscoveredVariable): string {
  return parseVariableValue(variable.value) ? variable.value : variable.hex;
}

interface Entry {
  readonly binding: VariableBinding;
  readonly base: boolean;
}

/**
 * Consecutive declarations of one name with one value in plain scopes. Only
 * a declaration of the same name with another value ends a run: names never
 * interact, and moving a declaration past one that sets the same value cannot
 * change which value wins.
 */
interface Run {
  readonly name: string;
  readonly value: string;
  readonly scopes: string[];
  base: boolean;
}

/** Drops `overflow` entries, scoped declarations from the end first, then document-wide ones. */
function trim(entries: readonly Entry[], overflow: number): Entry[] {
  const drop = new Set<Entry>();
  for (const pass of [false, true]) {
    for (let i = entries.length - 1; i >= 0 && drop.size < overflow; i--) {
      const entry = entries[i];
      if (entry && (pass || !entry.base)) drop.add(entry);
    }
  }
  return entries.filter((entry) => !drop.has(entry));
}

/**
 * Turns a role's variables into bindings, in first-seen order (later scopes
 * of equal specificity must still win). A name declared with the same value
 * in several plain scopes in a row becomes one binding per selector list
 * instead of one per scope: Ant Design's per-instance `.css-var-_R_*`
 * classes, and theme-zone classes that each re-declare the whole token set
 * (Carbon's `.cds--white`, `.cds--g10`, …, where neighbouring themes share
 * most values). A run ends only at a declaration of the same name with
 * another value, so no element sees a different winner. When the cap still
 * applies, scoped declarations are dropped before document-wide ones.
 */
export function collapseBindings(variables: readonly DiscoveredVariable[], max = MAX_BINDINGS_PER_ROLE): CollapsedBindings {
  const slots: (Entry | Run)[] = [];
  const open = new Map<string, Run>();
  for (const variable of variables) {
    const value = bindingValue(variable);
    const scope = variable.scope.trim();
    const run = open.get(variable.name);
    if (!PLAIN_SCOPE.test(scope)) {
      if (run && run.value !== value) open.delete(variable.name);
      slots.push({ binding: { name: variable.name, scope: variable.scope, value }, base: variable.baseScope });
      continue;
    }
    if (run && run.value === value) {
      if (!run.scopes.includes(scope)) run.scopes.push(scope);
      run.base &&= variable.baseScope;
      continue;
    }
    const next: Run = { name: variable.name, value, scopes: [scope], base: variable.baseScope };
    open.set(variable.name, next);
    slots.push(next);
  }
  const entries: Entry[] = [];
  for (const slot of slots) {
    if ('binding' in slot) {
      entries.push(slot);
    } else if (slot.scopes.length < MIN_REPEATS) {
      for (const scope of slot.scopes) entries.push({ binding: { name: slot.name, scope, value: slot.value }, base: slot.base });
    } else {
      for (const scope of chunk(slot.scopes)) entries.push({ binding: { name: slot.name, scope, value: slot.value }, base: false });
    }
  }
  const overflow = Math.max(0, entries.length - max);
  const kept = overflow > 0 ? trim(entries, overflow) : entries;
  return { bindings: kept.map((entry) => entry.binding), dropped: overflow };
}
