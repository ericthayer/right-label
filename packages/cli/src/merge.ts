/**
 * Merges the maps detected on several screens into one pinned map.
 *
 * Rule (documented in docs/pinned-maps.md):
 * - URLs are taken in the order given; the first one is the reference.
 * - A role's `source` and `foreground` come from the first page that detected
 *   the role. A later page that sees the same role with the same source
 *   (within one channel step) adds its variables, foreground variables and
 *   literals; one that sees a different source adds nothing and is reported
 *   as a conflict for the vendor to settle by hand.
 * - Variables are unique by name + scope. The first value is kept; a later,
 *   different value is reported.
 * - Logo slots are unique by kind + selector. The first size is kept; a later
 *   size more than 1px off is reported.
 * - `coverage` is dropped: it is an auto-mode estimate, not part of a pin.
 * Output order is deterministic: roles in `COLOR_ROLES` order, everything else
 * in first-seen order.
 */
import {
  COLOR_ROLES,
  SCHEMA_VERSION,
  type ColorRole,
  type LogoSlot,
  type RoleBinding,
  type TokenMap,
  type VariableBinding,
} from '@right-label/core';
import { sameColor, sameValue } from './colors.js';
import type { ScannedPage } from './types.js';

export type MergeNoteKind = 'source-conflict' | 'variable-conflict' | 'slot-size-conflict';

export interface MergeNote {
  readonly kind: MergeNoteKind;
  readonly message: string;
}

export interface MergeResult {
  readonly tokenMap: TokenMap;
  readonly notes: readonly MergeNote[];
}

interface RoleDraft {
  source: string;
  sourceUrl: string;
  foreground: string | undefined;
  textOn: RoleBinding['textOn'];
  variables: Map<string, VariableBinding>;
  foregroundVariables: Map<string, VariableBinding>;
  literals: string[];
}

const variableKey = (variable: VariableBinding): string => `${variable.name}@${variable.scope}`;

function addVariables(
  into: Map<string, VariableBinding>,
  variables: readonly VariableBinding[] | undefined,
  role: ColorRole,
  url: string,
  notes: MergeNote[],
): void {
  for (const variable of variables ?? []) {
    const existing = into.get(variableKey(variable));
    if (!existing) {
      const { name, scope, value, channel, hostScope } = variable;
      into.set(variableKey(variable), {
        name,
        scope,
        value,
        ...(channel === undefined ? {} : { channel }),
        ...(hostScope === undefined ? {} : { hostScope }),
      });
    } else if (!sameValue(existing.value, variable.value)) {
      notes.push({
        kind: 'variable-conflict',
        message: `${role}: ${variableKey(variable)} is "${existing.value}" on the first page that declares it but "${variable.value}" on ${url}; kept the first`,
      });
    }
  }
}

function addLiterals(draft: RoleDraft, literals: readonly string[]): void {
  for (const literal of literals) {
    if (!draft.literals.some((known) => sameColor(known, literal))) draft.literals.push(literal);
  }
}

function startRole(binding: RoleBinding, url: string, role: ColorRole, notes: MergeNote[]): RoleDraft {
  const draft: RoleDraft = {
    source: binding.source,
    sourceUrl: url,
    foreground: binding.foreground,
    textOn: binding.textOn,
    variables: new Map(),
    foregroundVariables: new Map(),
    literals: [],
  };
  extendRole(draft, binding, url, role, notes);
  return draft;
}

function extendRole(draft: RoleDraft, binding: RoleBinding, url: string, role: ColorRole, notes: MergeNote[]): void {
  addVariables(draft.variables, binding.variables, role, url, notes);
  addVariables(draft.foregroundVariables, binding.foregroundVariables, role, url, notes);
  addLiterals(draft, binding.literals);
  draft.foreground ??= binding.foreground;
  draft.textOn ??= binding.textOn;
}

function finishRole(draft: RoleDraft): RoleBinding {
  const foregroundVariables = [...draft.foregroundVariables.values()];
  return {
    source: draft.source,
    variables: [...draft.variables.values()],
    literals: draft.literals,
    ...(draft.foreground !== undefined ? { foreground: draft.foreground } : {}),
    ...(foregroundVariables.length > 0 ? { foregroundVariables } : {}),
    ...(draft.textOn !== undefined && draft.textOn.length > 0 ? { textOn: draft.textOn } : {}),
  };
}

function mergeSlots(pages: readonly ScannedPage[], notes: MergeNote[]): LogoSlot[] {
  const slots = new Map<string, LogoSlot>();
  for (const { url, report } of pages) {
    for (const slot of report.tokenMap.logoSlots) {
      const key = `${slot.kind}|${slot.selector}`;
      const existing = slots.get(key);
      if (!existing) {
        slots.set(key, { ...slot });
      } else if (Math.abs(existing.width - slot.width) > 1 || Math.abs(existing.height - slot.height) > 1) {
        notes.push({
          kind: 'slot-size-conflict',
          message: `${slot.kind} logo ${slot.selector} is ${existing.width}×${existing.height} on the first page but ${slot.width}×${slot.height} on ${url}; kept the first`,
        });
      }
    }
  }
  return [...slots.values()];
}

/** Merges per-page detections into one pinned token map. */
export function mergeScans(pages: readonly ScannedPage[]): MergeResult {
  const notes: MergeNote[] = [];
  const drafts = new Map<ColorRole, RoleDraft>();
  for (const { url, report } of pages) {
    for (const role of COLOR_ROLES) {
      const binding = report.tokenMap.roles[role];
      if (!binding) continue;
      const draft = drafts.get(role);
      if (!draft) drafts.set(role, startRole(binding, url, role, notes));
      else if (sameColor(draft.source, binding.source)) extendRole(draft, binding, url, role, notes);
      else {
        notes.push({
          kind: 'source-conflict',
          message: `${role} is ${draft.source} on ${draft.sourceUrl} but ${binding.source} on ${url}; kept ${draft.source} and ignored ${url}'s ${role} bindings`,
        });
      }
    }
  }
  const roles: Partial<Record<ColorRole, RoleBinding>> = {};
  for (const role of COLOR_ROLES) {
    const draft = drafts.get(role);
    if (draft) roles[role] = finishRole(draft);
  }
  return {
    tokenMap: { version: SCHEMA_VERSION, pinned: true, roles, logoSlots: mergeSlots(pages, notes) },
    notes,
  };
}
