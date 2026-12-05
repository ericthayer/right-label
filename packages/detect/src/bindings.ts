/** Turns role sources into full bindings: variables, literal ramps, foregrounds, coverage. Pure. */
import { COLOR_ROLES, type ColorRole, type Oklch, type RoleBinding, type VariableBinding } from '@right-label/core';
import { collapseBindings } from './collapse.js';
import { composite, hueDistance, inRamp, isBrandChromatic, opaqueHex, RAMP_HUE_TOLERANCE } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, RulePairing, UsageStats } from './model.js';
import { classifyName, isNeutralName, isSemanticName, isSemanticSelector, nameLayer } from './name-hints.js';
import { semanticHexes, type RoleSources } from './roles.js';
import { entryArea } from './usage.js';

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

const BRAND_ROLES: readonly ColorRole[] = ['primary', 'secondary', 'accent'];
const MAX_LITERALS_PER_ROLE = 400;

interface Draft {
  readonly source: ParsedColor;
  /** False for a grey brand role: it binds by name only, never by value. */
  readonly chromatic: boolean;
  /** A grey secondary or accent: see `quietMember`. */
  readonly quiet: boolean;
  readonly variables: DiscoveredVariable[];
  readonly literals: string[];
  /** Named or structural candidates for `foregroundVariables`, filtered once the foreground is known. */
  readonly foregroundCandidates: { variable: DiscoveredVariable; certain: boolean }[];
}

type Drafts = Partial<Record<ColorRole, Draft>>;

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

/** Sources that may bind by value: chromatic brand roles, and the exact neutral surface/text colours. */
function valueSources(drafts: Drafts): RoleSources {
  const sources: RoleSources = {};
  for (const role of COLOR_ROLES) {
    const draft = drafts[role];
    if (draft && (draft.chromatic || !BRAND_ROLES.includes(role))) sources[role] = draft.source;
  }
  return sources;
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

function draftsFor(sources: RoleSources): Drafts {
  const drafts: Drafts = {};
  for (const role of COLOR_ROLES) {
    const source = sources[role];
    if (!source) continue;
    const chromatic = isBrandChromatic(source.color);
    const quiet = (role === 'secondary' || role === 'accent') && !chromatic;
    drafts[role] = { source, chromatic, quiet, variables: [], literals: [], foregroundCandidates: [] };
  }
  return drafts;
}

const ROLE_IN_SELECTOR: Readonly<Partial<Record<ColorRole, RegExp>>> = {
  secondary: /(?:^|[^a-z])secondary(?:$|[^a-z])/i,
  accent: /(?:^|[^a-z])(?:accent|tertiary)(?:$|[^a-z])/i,
};

/**
 * A grey secondary or accent (Bootstrap's `#6c757d`, shadcn's `#f5f5f5`)
 * names a de-emphasis level, not a brand hue: muted text, borders and hover
 * fills share its colour and often its global token. It is reported, with
 * its foreground, so the studio can show it, but in auto mode it binds no
 * literals and no global tokens. It binds only component variables declared
 * in its exact colour in a rule whose selector names the role
 * (`.btn-secondary { --bs-btn-bg: #6c757d }`): the host itself marks that
 * component as its secondary action.
 */
function quietMember(variable: DiscoveredVariable, drafts: Drafts): Draft | null {
  for (const role of ['secondary', 'accent'] as const) {
    const draft = drafts[role];
    if (!draft?.quiet || variable.baseScope || !ROLE_IN_SELECTOR[role]?.test(variable.scope)) continue;
    if (opaqueHex(variable.hex) === opaqueHex(draft.source.hex) && !isSemanticName(variable.name)) return draft;
  }
  return null;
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
      ? findForeground(draft, input)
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

/** Bound variable keys: `name|scope` for every scope a (possibly collapsed) binding lists. */
function boundKeys(bindings: readonly VariableBinding[]): Set<string> {
  const keys = new Set<string>();
  for (const binding of bindings) {
    keys.add(`${binding.name}|${binding.scope}`);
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
  let total = 0;
  let covered = 0;
  for (const entry of input.usage.entries.values()) {
    const area = entryArea(entry);
    total += area;
    if (hexes.has(opaqueHex(entry.hex))) covered += area;
  }
  return total > 0 ? Math.round((covered / total) * 1000) / 1000 : 0;
}
