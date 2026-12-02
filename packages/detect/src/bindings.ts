/** Turns role sources into full bindings: variables, literal ramps, foregrounds, coverage. Pure. */
import { COLOR_ROLES, type ColorRole, type RoleBinding, type VariableBinding } from '@right-label/core';
import { hueDistance, inRamp, opaqueHex } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, RulePairing, UsageStats } from './model.js';
import { classifyName, isSemanticName, isSemanticSelector, nameLayer, type NameHint } from './name-hints.js';
import { semanticHexes, type RoleSources } from './roles.js';
import { entryArea } from './usage.js';

export interface BindingInput {
  readonly sources: RoleSources;
  readonly variables: readonly DiscoveredVariable[];
  readonly literals: ReadonlyMap<string, LiteralUse>;
  readonly pairings: readonly RulePairing[];
  readonly usage: UsageStats;
}

const BRAND_ROLES: readonly ColorRole[] = ['primary', 'secondary', 'accent'];
const MAX_PER_ROLE = 400;

interface Draft {
  readonly source: ParsedColor;
  readonly variables: DiscoveredVariable[];
  readonly literals: string[];
  /** Named or structural candidates for `foregroundVariables`, filtered once the foreground is known. */
  readonly foregroundCandidates: { variable: DiscoveredVariable; certain: boolean }[];
}

type Drafts = Partial<Record<ColorRole, Draft>>;

/** The role whose ramp (or exact colour) `color` falls in. Nearest hue wins between ramps. */
export function roleByColor(color: ParsedColor, sources: RoleSources, layer: 'background' | 'foreground' | null): ColorRole | null {
  let nearest: { role: ColorRole; distance: number } | null = null;
  for (const role of BRAND_ROLES) {
    const source = sources[role];
    if (!source) continue;
    if (source.hex === color.hex) return role;
    if (!inRamp(color.color, source.color)) continue;
    const distance = hueDistance(color.color.h, source.color.h);
    if (!nearest || distance < nearest.distance) nearest = { role, distance };
  }
  if (nearest) return nearest.role;
  // Neutral roles have no ramp: only the exact colour, on the matching side of a text/background pair.
  if (sources.surface?.hex === color.hex && layer !== 'foreground') return 'surface';
  if (sources.text?.hex === color.hex && layer !== 'background') return 'text';
  return null;
}

function toBinding(variable: DiscoveredVariable): VariableBinding {
  return { name: variable.name, scope: variable.scope, value: variable.value };
}

function topKey(counts: ReadonlyMap<string, number>): string | null {
  let top: string | null = null;
  let max = 0;
  for (const [key, count] of counts) {
    if (count > max) {
      top = key;
      max = count;
    }
  }
  return top;
}

/** Every opaque hex a draft controls. */
function controlled(draft: Draft): Set<string> {
  const set = new Set<string>([opaqueHex(draft.source.hex)]);
  for (const literal of draft.literals) set.add(opaqueHex(literal));
  for (const variable of draft.variables) set.add(opaqueHex(variable.hex));
  return set;
}

/** The colour the host writes on a role: measured first, then rule pairs, then a named variable. */
function findForeground(draft: Draft, input: BindingInput): string | null {
  const painted = controlled(draft);
  const measured = new Map<string, number>();
  for (const [background, texts] of input.usage.onColor) {
    if (!painted.has(opaqueHex(background))) continue;
    for (const [text, area] of texts) measured.set(text, (measured.get(text) ?? 0) + area);
  }
  const fromUsage = topKey(measured);
  if (fromUsage !== null) return fromUsage;
  const paired = new Map<string, number>();
  for (const pairing of input.pairings) {
    if (!painted.has(opaqueHex(pairing.background)) || painted.has(opaqueHex(pairing.foreground))) continue;
    paired.set(pairing.foreground, (paired.get(pairing.foreground) ?? 0) + 1);
  }
  const fromRules = topKey(paired);
  if (fromRules !== null) return fromRules;
  const ranked = draft.foregroundCandidates
    .filter((candidate) => candidate.certain)
    .sort((a, b) => Number(b.variable.active) - Number(a.variable.active) || Number(b.variable.baseScope) - Number(a.variable.baseScope));
  return ranked[0]?.variable.hex ?? null;
}

/** Scopes (selectors) in which a background-side variable carries a role colour. */
function paintedScopes(drafts: Drafts): Map<string, ColorRole> {
  const scopes = new Map<string, ColorRole>();
  for (const role of BRAND_ROLES) {
    for (const variable of drafts[role]?.variables ?? []) {
      if (!variable.baseScope && nameLayer(variable.name) === 'background' && !scopes.has(variable.scope)) {
        scopes.set(variable.scope, role);
      }
    }
  }
  return scopes;
}

function assignVariables(drafts: Drafts, input: BindingInput): DiscoveredVariable[] {
  const unassigned: DiscoveredVariable[] = [];
  for (const variable of input.variables) {
    if (variable.alias) continue;
    const hint: NameHint | null = classifyName(variable.name);
    const named = hint ? drafts[hint.role] : undefined;
    if (hint && named) {
      if (hint.kind === 'foreground') {
        named.foregroundCandidates.push({ variable, certain: hint.strength >= 0.9 });
      } else {
        named.variables.push(variable);
      }
      continue;
    }
    if (hint || isSemanticName(variable.name) || isSemanticSelector(variable.scope)) continue;
    const role = roleByColor(variable, input.sources, nameLayer(variable.name));
    const draft = role ? drafts[role] : undefined;
    if (draft) draft.variables.push(variable);
    else unassigned.push(variable);
  }
  return unassigned;
}

/** Builds the `roles` part of a TokenMap. */
export function buildRoleBindings(input: BindingInput): Partial<Record<ColorRole, RoleBinding>> {
  const drafts: Drafts = {};
  for (const role of COLOR_ROLES) {
    const source = input.sources[role];
    if (source) drafts[role] = { source, variables: [], literals: [], foregroundCandidates: [] };
  }
  const unassigned = assignVariables(drafts, input);

  // `.btn-primary { --bs-btn-bg: <primary>; --bs-btn-color: #fff }`: the sibling carries the foreground.
  const scopes = paintedScopes(drafts);
  for (const variable of unassigned) {
    const role = scopes.get(variable.scope);
    if (role && nameLayer(variable.name) === 'foreground') {
      drafts[role]?.foregroundCandidates.push({ variable, certain: false });
    }
  }

  const semantic = semanticHexes(input);
  for (const literal of input.literals.values()) {
    const role = roleByColor(literal, input.sources, null);
    const draft = role ? drafts[role] : undefined;
    if (!draft || draft.literals.length >= MAX_PER_ROLE) continue;
    if (semantic.has(literal.hex) && literal.hex !== draft.source.hex) continue;
    draft.literals.push(literal.hex);
  }

  const roles: Partial<Record<ColorRole, RoleBinding>> = {};
  for (const role of COLOR_ROLES) {
    const draft = drafts[role];
    if (!draft) continue;
    const foreground = BRAND_ROLES.includes(role)
      ? findForeground(draft, input)
      : role === 'surface'
        ? (drafts.text?.source.hex ?? null)
        : null;
    const foregroundVariables: DiscoveredVariable[] = [];
    for (const candidate of draft.foregroundCandidates) {
      if (foreground !== null && candidate.variable.hex === foreground) foregroundVariables.push(candidate.variable);
      else if (candidate.certain) foregroundVariables.push(candidate.variable);
      else if (inRamp(candidate.variable.color, draft.source.color)) draft.variables.push(candidate.variable);
    }
    roles[role] = {
      source: draft.source.hex,
      variables: draft.variables.slice(0, MAX_PER_ROLE).map(toBinding),
      literals: [...new Set(draft.literals)].sort(),
      ...(foreground === null ? {} : { foreground }),
      ...(foregroundVariables.length === 0 ? {} : { foregroundVariables: foregroundVariables.map(toBinding) }),
    };
  }
  return roles;
}

/**
 * Share of sampled coloured area the map controls, 0..1: area painted in a
 * colour that a bound variable carries or that sits in a role's literals.
 * A role known only by its source (nothing to re-declare or rewrite) adds nothing.
 */
export function computeCoverage(roles: Partial<Record<ColorRole, RoleBinding>>, input: BindingInput): number {
  const hexes = new Set<string>();
  const bound = new Set<string>();
  for (const binding of Object.values(roles)) {
    for (const literal of binding.literals) hexes.add(opaqueHex(literal));
    for (const v of [...binding.variables, ...(binding.foregroundVariables ?? [])]) bound.add(`${v.name}|${v.scope}`);
  }
  for (const variable of input.variables) {
    if (bound.has(`${variable.name}|${variable.scope}`)) hexes.add(opaqueHex(variable.hex));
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
