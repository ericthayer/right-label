/** Collapses identical declarations repeated across many scopes and bounds a role's list. Pure. */
import { parseVariableValue, type VariableBinding } from '@right-label/core';
import type { DiscoveredVariable } from './model.js';

/** Bindings kept per role after collapsing. */
export const MAX_BINDINGS_PER_ROLE = 400;
/** Longest selector list one collapsed binding may carry (core accepts scopes up to 512 characters). */
const MAX_SCOPE_LIST = 480;
/** Scopes collapse only when a declaration repeats in at least this many of them. */
const MIN_REPEATS = 3;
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

/** Names declared with one value in every plain scope: their declarations can merge without reordering conflicts. */
function uniform(variables: readonly DiscoveredVariable[]): Map<string, string[]> {
  const values = new Map<string, string | null>();
  const scopes = new Map<string, string[]>();
  for (const variable of variables) {
    const scope = variable.scope.trim();
    if (!PLAIN_SCOPE.test(scope)) continue;
    const seen = values.get(variable.name);
    values.set(variable.name, seen === undefined || seen === variable.value ? variable.value : null);
    const list = scopes.get(variable.name) ?? [];
    if (!list.includes(scope)) list.push(scope);
    scopes.set(variable.name, list);
  }
  const out = new Map<string, string[]>();
  for (const [name, list] of scopes) {
    if (values.get(name) !== null && list.length >= MIN_REPEATS) out.set(name, list);
  }
  return out;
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
 * in many plain scopes (Ant Design's per-instance `.css-var-_R_*` classes)
 * becomes one binding per selector list instead of one per scope. When the
 * cap still applies, scoped declarations are dropped before document-wide ones.
 */
export function collapseBindings(variables: readonly DiscoveredVariable[], max = MAX_BINDINGS_PER_ROLE): CollapsedBindings {
  const merged = uniform(variables);
  const emitted = new Set<string>();
  const entries: Entry[] = [];
  for (const variable of variables) {
    const scopes = merged.get(variable.name);
    if (scopes && PLAIN_SCOPE.test(variable.scope.trim())) {
      if (emitted.has(variable.name)) continue;
      emitted.add(variable.name);
      for (const scope of chunk(scopes)) entries.push({ binding: { name: variable.name, scope, value: bindingValue(variable) }, base: false });
      continue;
    }
    entries.push({ binding: { name: variable.name, scope: variable.scope, value: bindingValue(variable) }, base: variable.baseScope });
  }
  const overflow = Math.max(0, entries.length - max);
  const kept = overflow > 0 ? trim(entries, overflow) : entries;
  return { bindings: kept.map((entry) => entry.binding), dropped: overflow };
}
