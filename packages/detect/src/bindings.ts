/** Turns role sources into full bindings: variables, literal ramps, foregrounds, coverage. Pure. */
import { COLOR_ROLES, type ColorRole, type Oklch, type RoleBinding, type VariableBinding } from '@right-label/core';
import { splitBindings, type SplitColor } from './channels.js';
import { collapseBindings } from './collapse.js';
import { BRAND_ROLES, draftsFor, findForeground, paintedScopes, quietMember, textPairs, valueSources, type Draft, type Drafts } from './drafts.js';
import { composite, hueDistance, inRamp, isBrandChromatic, MIN_SATURATION, opaqueHex, RAMP_HUE_TOLERANCE, saturation } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, RulePairing, RuleRecord, UsageStats } from './model.js';
import { classifyName, isNeutralName, isSemanticName, isSemanticSelector, nameLayer } from './name-hints.js';
import { placeOnBackgrounds } from './placed.js';
import { semanticHexes, type RoleSources } from './roles.js';
import { aliasTarget, isStatusName, isStatusSelector, isStatusVariable, statusAliasTargets } from './status.js';

export interface BindingInput {
  readonly sources: RoleSources;
  readonly variables: readonly DiscoveredVariable[];
  readonly literals: ReadonlyMap<string, LiteralUse>;
  readonly pairings: readonly RulePairing[];
  readonly usage: UsageStats;
  /** HSL colours split over sibling channel variables (`--bulma-primary-h/-s/-l`). */
  readonly splitColors?: readonly SplitColor[];
  /**
   * The host's style rules. With them, a grey primary's variables are placed
   * on the rules that paint it as a background (`placeOnBackgrounds`)
   * instead of re-declared where the host declares them.
   */
  readonly rules?: readonly RuleRecord[];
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
 * The role whose ramp `color` falls in, by value, both as painted on the
 * surface and opaque. Only a chromatic colour
 * joins a chromatic brand role (nearest hue wins between ramps); greys never
 * join a brand role by value, so a black or grey brand binds by name only.
 * Neutral roles take only their exact colour, on the matching side of a pair.
 */
export function roleByColor(color: ParsedColor, sources: RoleSources, layer: 'background' | 'foreground' | null): ColorRole | null {
  const seen = painted(color.color, sources);
  const own = { ...color.color, alpha: 1 };
  let nearest: { role: ColorRole; distance: number } | null = null;
  for (const role of BRAND_ROLES) {
    const source = sources[role];
    // Composited on a tinted surface even a black overlay takes its hue: the colour itself must be in the ramp too.
    if (!source || !inRamp(seen, source.color) || !inRamp(own, source.color)) continue;
    const distance = hueDistance(seen.h, source.color.h);
    if (!nearest || distance < nearest.distance) nearest = { role, distance };
  }
  if (nearest) return nearest.role;
  if (sources.surface?.hex === color.hex && layer !== 'foreground') return 'surface';
  if (sources.text?.hex === color.hex && layer !== 'background') return 'text';
  return null;
}

/** Below this chroma a colour has no hue to shift: remapping leaves it neutral. */
const PURE_GREY_CHROMA = 0.005;

/**
 * True when a variable named for a role paints a colour outside that role's
 * ramp. Under a chromatic source: a different hue (beyond the ramp
 * tolerance), or a tinted grey (a slate scale named `primaryDark`); light
 * tints such as `--primary-50` keep the hue and stay in. Under a grey
 * source: any hue (`--cds-button-primary: #0f62fe` under a `#171717` primary).
 */
export function offRamp(color: Oklch, source: Oklch): boolean {
  if (!isBrandChromatic(source)) return isBrandChromatic(color);
  if (color.c < PURE_GREY_CHROMA) return false;
  return saturation(color) < MIN_SATURATION || hueDistance(color.h, source.h) > RAMP_HUE_TOLERANCE;
}

/** Lightness gap beyond which a numbered step of a grey brand ramp reads as a page grey. */
const GREY_STEP_SPAN = 0.35;

/**
 * True for a numbered step of an achromatic brand ramp far in lightness from
 * the source (`--p-primary-200: #e2e8f0` under a `#020617` primary). Without
 * a hue, only lightness marks a step as the brand: the far steps are the
 * borders and fills every grey UI already uses. The role's own unnumbered
 * variable (`.dark { --primary: #e5e5e5 }`) is always kept.
 */
export function farGreyStep(name: string, color: Oklch, source: Oklch): boolean {
  return !isBrandChromatic(source) && /-\d{2,3}$/.test(name) && Math.abs(color.l - source.l) > GREY_STEP_SPAN;
}

/**
 * Aliases are normally left alone: re-declaring their target is enough. A
 * brand-named alias whose direct target is not named for the same role
 * (PrimeNG `--p-primary-950: var(--p-surface-950)`) is the only handle on
 * that role, since re-declaring the target would recolour the neutral scale,
 * so it is bound itself (with its resolved colour as the value).
 */
function aliasRole(variable: DiscoveredVariable, drafts: Drafts, sources: RoleSources): Draft | null {
  const hint = classifyName(variable.name);
  if (!hint || hint.kind === 'foreground' || !BRAND_ROLES.includes(hint.role)) return null;
  const draft = drafts[hint.role];
  const target = aliasTarget(variable.value);
  if (!draft || draft.quiet || target === null || classifyName(target)?.role === hint.role) return null;
  const seen = painted(variable.color, sources);
  return offRamp(seen, draft.source.color) || farGreyStep(variable.name, seen, draft.source.color) ? null : draft;
}

/**
 * Names with a declaration that applies to the page now: active, or on a
 * document-wide scope outside any `@media`/`@supports` that does not apply.
 */
function appliedNames(variables: readonly DiscoveredVariable[]): Set<string> {
  const names = new Set<string>();
  for (const variable of variables) {
    if (variable.active || (variable.baseScope && !variable.inactive)) names.add(variable.name);
  }
  return names;
}

/**
 * True for a declaration in an `@media`/`@supports` block that does not apply
 * now, of a name the page currently takes from another declaration. A
 * re-declaration carries no condition, so binding it would apply the other
 * mode's colour now wherever its selector matches: Django declares
 * `--community-img-bg` light on `:root` and dark on
 * `html:not([data-theme="light"])` inside `prefers-color-scheme: dark`, and
 * the dark value, re-declared unconditionally, turned the light card navy
 * under its own navy text.
 */
function escapesCondition(variable: DiscoveredVariable, applied: ReadonlySet<string>): boolean {
  return variable.inactive && applied.has(variable.name);
}

function assignVariables(drafts: Drafts, input: BindingInput, offHue: string[]): DiscoveredVariable[] {
  const unassigned: DiscoveredVariable[] = [];
  const applied = appliedNames(input.variables);
  const aliases: { variable: DiscoveredVariable; draft: Draft }[] = [];
  const byValue = valueSources(drafts);
  const statusTargets = statusAliasTargets(input.variables);
  const neutralOnly: RoleSources = {
    ...(byValue.surface ? { surface: byValue.surface } : {}),
    ...(byValue.text ? { text: byValue.text } : {}),
  };
  for (const variable of input.variables) {
    if (escapesCondition(variable, applied)) continue;
    if (variable.alias) {
      const draft = aliasRole(variable, drafts, input.sources);
      if (draft) aliases.push({ variable, draft });
      continue;
    }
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
      if (BRAND_ROLES.includes(hint.role) && farGreyStep(variable.name, seen, named.source.color)) continue;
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
    // A status scale joins no role by hue, unless it is the role's own colour (a red brand's red).
    if (draft && isStatusVariable(variable, statusTargets) && opaqueHex(variable.hex) !== opaqueHex(draft.source.hex)) continue;
    if (draft) draft.variables.push(variable);
    else unassigned.push(variable);
  }
  for (const { variable, draft } of aliases) {
    const target = aliasTarget(variable.value);
    if (!draft.variables.some((bound) => bound.name === target)) draft.variables.push(variable);
  }
  return unassigned;
}

/**
 * The brand role a split colour belongs to, by the same rules as a whole
 * colour variable: a name for a brand role binds it to that role while its
 * colour stays in the role's ramp; an unnamed one joins the ramp its colour
 * is in. Status names and scopes, semantic names and neutral roles never bind.
 */
export function splitColorRole(split: SplitColor, drafts: Drafts, sources: RoleSources): ColorRole | null {
  if (isStatusName(split.stem) || isStatusSelector(split.scope)) return null;
  const seen = painted(split.color, sources);
  const hint = classifyName(split.stem);
  if (hint) {
    const draft = drafts[hint.role];
    if (hint.kind === 'foreground' || !BRAND_ROLES.includes(hint.role) || !draft || draft.quiet) return null;
    return offRamp(seen, draft.source.color) || farGreyStep(split.stem, seen, draft.source.color) ? null : hint.role;
  }
  if (isSemanticName(split.stem) || isSemanticSelector(split.scope)) return null;
  const brand: RoleSources = {};
  const byValue = valueSources(drafts);
  for (const role of BRAND_ROLES) if (byValue[role]) brand[role] = byValue[role];
  return roleByColor(split, brand, null);
}


/**
 * True for a grey brand source the page paints more text than background
 * with (shadcn's black `--primary`, which is also its heading and active-link
 * colour). A grey that mostly fills controls (PrimeNG's slate `#020617`
 * buttons) is a brand fill and keeps its document-wide bindings.
 */
export function textLike(draft: Draft, usage: UsageStats): boolean {
  const entry = usage.entries.get(draft.source.hex);
  return !draft.chromatic && entry !== undefined && entry.textArea > entry.backgroundArea;
}

/**
 * True for a colour the page paints more text than background with: under a
 * grey primary, a step of its ramp that is also the host's text ramp
 * (PrimeNG's noir preset aliases `--p-primary-600` to the slate
 * `--p-surface-600`, and writes active-nav and muted text with it).
 */
function paintsText(hex: string, usage: UsageStats): boolean {
  const entry = usage.entries.get(hex);
  return entry !== undefined && entry.textArea > entry.backgroundArea;
}

/**
 * How a grey primary's variables are bound. A grey the page mostly writes
 * text in (shadcn's black `--primary`, `textLike`) goes, with its
 * foregrounds, only on the rules that fill with it (`placeOnBackgrounds`).
 * A grey that mostly fills controls (PrimeNG's `#020617`) keeps its
 * document-wide bindings, except for the steps of its ramp the page writes
 * text in: those are the neutral text ramp, and a ramp mapped onto a brand
 * colour would turn them into light tints of it (slate text turning salmon
 * at 2:1). They are placed on the rules that fill with them instead, so the
 * text keeps its colour. Null for a chromatic primary, or without rules.
 */
function placeGreyPrimary(
  draft: Draft,
  foregroundVariables: readonly DiscoveredVariable[],
  input: BindingInput,
): { readonly bindings: readonly VariableBinding[]; readonly foregrounds: readonly VariableBinding[]; readonly dropped: number } | null {
  if (!input.rules || draft.chromatic) return null;
  if (textLike(draft, input.usage)) {
    const placed = placeOnBackgrounds(draft.variables, foregroundVariables, input.variables, input.rules);
    return { bindings: placed.bindings, foregrounds: placed.foregrounds, dropped: placed.dropped };
  }
  const source = opaqueHex(draft.source.hex);
  const textSteps = draft.variables.filter((variable) => opaqueHex(variable.hex) !== source && paintsText(variable.hex, input.usage));
  if (textSteps.length === 0) return null;
  const rest = collapseBindings(draft.variables.filter((variable) => !textSteps.includes(variable)));
  const steps = placeOnBackgrounds(textSteps, [], input.variables, input.rules);
  const foregrounds = collapseBindings(foregroundVariables);
  return {
    bindings: [...rest.bindings, ...steps.bindings],
    foregrounds: foregrounds.bindings,
    dropped: rest.dropped + steps.dropped + foregrounds.dropped,
  };
}

/** Builds the `roles` part of a TokenMap, and what was left out. */
export function buildRoleBindings(input: BindingInput): RoleBindings {
  const drafts = draftsFor(input.sources);
  const offHue: string[] = [];
  const unassigned = assignVariables(drafts, input, offHue);
  const split = new Map<ColorRole, VariableBinding[]>();
  for (const color of input.splitColors ?? []) {
    const role = splitColorRole(color, drafts, input.sources);
    if (role) split.set(role, [...(split.get(role) ?? []), ...splitBindings(color)]);
  }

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
    // A grey primary is often the text colour too: what the page writes text in takes the brand only where it fills.
    const placed = role === 'primary' ? placeGreyPrimary(draft, foregroundVariables, input) : null;
    const collapsed = placed ?? collapseBindings(draft.variables);
    const foregrounds = placed
      ? { bindings: placed.foregrounds, dropped: 0 }
      : collapseBindings(draft.quiet ? foregroundVariables.filter((v) => scopesBound.has(v.scope)) : foregroundVariables);
    cappedVariables += collapsed.dropped + foregrounds.dropped;
    const textOn = BRAND_ROLES.includes(role) ? textPairs(draft, input.usage) : [];
    roles[role] = {
      source: draft.source.hex,
      variables: [...collapsed.bindings, ...(split.get(role) ?? [])],
      literals: draft.quiet ? [] : [...new Set(draft.literals)].sort(),
      ...(foreground === null ? {} : { foreground }),
      ...(foregrounds.bindings.length === 0 ? {} : { foregroundVariables: foregrounds.bindings }),
      ...(textOn.length === 0 ? {} : { textOn }),
    };
  }
  return { roles, stats: { offHueNamed: offHue, cappedVariables, cappedLiterals } };
}

export { computeCoverage } from './coverage.js';
