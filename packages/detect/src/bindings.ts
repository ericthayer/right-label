/** Turns role sources into full bindings: variables, literal ramps, foregrounds, coverage. Pure. */
import { COLOR_ROLES, type ColorRole, type Oklch, type RoleBinding } from '@right-label/core';
import { collapseBindings } from './collapse.js';
import { BRAND_ROLES, draftsFor, findForeground, paintedScopes, quietMember, valueSources, type Drafts } from './drafts.js';
import { composite, hueDistance, inRamp, isBrandChromatic, RAMP_HUE_TOLERANCE } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, RulePairing, UsageStats } from './model.js';
import { classifyName, isNeutralName, isSemanticName, isSemanticSelector, nameLayer } from './name-hints.js';
import { semanticHexes, type RoleSources } from './roles.js';

export interface BindingInput {
  readonly sources: RoleSources;
  readonly variables: readonly DiscoveredVariable[];
  readonly literals: ReadonlyMap<string, LiteralUse>;
  readonly pairings: readonly RulePairing[];
  readonly usage: UsageStats;
}

/** What binding left out, so callers can tell a thin map from a careful one. */
export interface BindingStats {
  /** Variables named for a brand role but painted in another hue (`--brand-colour` far from the detected primary). */
  readonly offHueNamed: readonly string[];
  /** Variable bindings and literals dropped by the per-role caps. */
  readonly cappedVariables: number;
  readonly cappedLiterals: number;
}

export interface RoleBindings {
  readonly roles: Partial<Record<ColorRole, RoleBinding>>;
  readonly stats: BindingStats;
}

const MAX_LITERALS_PER_ROLE = 400;

/** The colour a value paints over the page: translucent colours are judged composited on the surface. */
function painted(color: Oklch, sources: RoleSources): Oklch {
  return composite(color, sources.surface?.color ?? null);
}

/**
 * The role whose ramp `color` falls in, by value. Only a chromatic colour
 * joins a chromatic brand role (nearest hue wins between ramps); greys never
 * join a brand role by value, so a black or grey brand binds by name only.
 * Neutral roles take only their exact colour, on the matching side of a pair.
 */
export function roleByColor(color: ParsedColor, sources: RoleSources, layer: 'background' | 'foreground' | null): ColorRole | null {
  const seen = painted(color.color, sources);
  let nearest: { role: ColorRole; distance: number } | null = null;
  for (const role of BRAND_ROLES) {
    const source = sources[role];
    if (!source || !inRamp(seen, source.color)) continue;
    const distance = hueDistance(seen.h, source.color.h);
    if (!nearest || distance < nearest.distance) nearest = { role, distance };
  }
  if (nearest) return nearest.role;
  if (sources.surface?.hex === color.hex && layer !== 'foreground') return 'surface';
  if (sources.text?.hex === color.hex && layer !== 'background') return 'text';
  return null;
}

/**
 * True when a variable named for a role paints a colour outside that role's
 * ramp: a different hue (beyond the ramp tolerance), or any hue under a grey
 * source. Greys under a chromatic source (`--primary-50`) stay in.
 */
export function offRamp(color: Oklch, source: Oklch): boolean {
  if (!isBrandChromatic(color)) return false;
  return !isBrandChromatic(source) || hueDistance(color.h, source.h) > RAMP_HUE_TOLERANCE;
}

function assignVariables(drafts: Drafts, input: BindingInput, offHue: string[]): DiscoveredVariable[] {
  const unassigned: DiscoveredVariable[] = [];
  const byValue = valueSources(drafts);
  const neutralOnly: RoleSources = {
    ...(byValue.surface ? { surface: byValue.surface } : {}),
    ...(byValue.text ? { text: byValue.text } : {}),
  };
  for (const variable of input.variables) {
    if (variable.alias) continue;
    const quiet = quietMember(variable, drafts);
    if (quiet) {
      quiet.variables.push(variable);
      continue;
    }
    const hint = classifyName(variable.name);
    const named = hint ? drafts[hint.role] : undefined;
    const seen = painted(variable.color, input.sources);
    if (named?.quiet) continue;
    if (hint && named) {
      if (hint.kind === 'foreground') {
        named.foregroundCandidates.push({ variable, certain: hint.strength >= 0.9 });
        continue;
      }
      if (!BRAND_ROLES.includes(hint.role) || !offRamp(seen, named.source.color)) {
        named.variables.push(variable);
        continue;
      }
      // Named for the role but painted in another hue: leave it to whichever ramp its value is in.
      offHue.push(`${variable.name}@${variable.scope}`);
    } else if (hint) {
      continue;
    }
    if (isSemanticName(variable.name) || isSemanticSelector(variable.scope)) continue;
    const neutral = isNeutralName(variable.name);
    const role = roleByColor(variable, neutral ? neutralOnly : byValue, nameLayer(variable.name));
    const draft = role ? drafts[role] : undefined;
    if (draft) draft.variables.push(variable);
    else unassigned.push(variable);
  }
  return unassigned;
}

/** Builds the `roles` part of a TokenMap, and what was left out. */
export function buildRoleBindings(input: BindingInput): RoleBindings {
  const drafts = draftsFor(input.sources);
  const offHue: string[] = [];
  const unassigned = assignVariables(drafts, input, offHue);

  // `.btn-primary { --bs-btn-bg: <primary>; --bs-btn-color: #fff }`: the sibling carries the foreground.
  const scopes = paintedScopes(drafts);
  for (const variable of unassigned) {
    const role = scopes.get(variable.scope);
    if (role && nameLayer(variable.name) === 'foreground') {
      drafts[role]?.foregroundCandidates.push({ variable, certain: false });
    }
  }

  const semantic = semanticHexes(input);
  const byValue = valueSources(drafts);
  let cappedLiterals = 0;
  for (const literal of input.literals.values()) {
    const role = roleByColor(literal, byValue, null);
    const draft = role ? drafts[role] : undefined;
    if (!draft) continue;
    if (semantic.has(literal.hex) && literal.hex !== draft.source.hex) continue;
    if (draft.literals.length >= MAX_LITERALS_PER_ROLE) cappedLiterals++;
    else draft.literals.push(literal.hex);
  }

  const roles: Partial<Record<ColorRole, RoleBinding>> = {};
  let cappedVariables = 0;
  for (const role of COLOR_ROLES) {
    const draft = drafts[role];
    if (!draft) continue;
    const foreground = BRAND_ROLES.includes(role)
      ? findForeground(draft, input.usage, input.pairings)
      : role === 'surface'
        ? (drafts.text?.source.hex ?? null)
        : null;
    const foregroundVariables: DiscoveredVariable[] = [];
    for (const candidate of draft.foregroundCandidates) {
      if (foreground !== null && candidate.variable.hex === foreground) foregroundVariables.push(candidate.variable);
      else if (candidate.certain) foregroundVariables.push(candidate.variable);
      else if (inRamp(painted(candidate.variable.color, input.sources), draft.source.color)) draft.variables.push(candidate.variable);
    }
    // A quiet role re-declares a foreground only beside a background it re-declares.
    const scopesBound = new Set(draft.variables.map((variable) => variable.scope));
    const collapsed = collapseBindings(draft.variables);
    const foregrounds = collapseBindings(draft.quiet ? foregroundVariables.filter((v) => scopesBound.has(v.scope)) : foregroundVariables);
    cappedVariables += collapsed.dropped + foregrounds.dropped;
    roles[role] = {
      source: draft.source.hex,
      variables: collapsed.bindings,
      literals: draft.quiet ? [] : [...new Set(draft.literals)].sort(),
      ...(foreground === null ? {} : { foreground }),
      ...(foregrounds.bindings.length === 0 ? {} : { foregroundVariables: foregrounds.bindings }),
    };
  }
  return { roles, stats: { offHueNamed: offHue, cappedVariables, cappedLiterals } };
}

export { computeCoverage } from './coverage.js';
