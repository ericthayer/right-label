/** Per-role working state while bindings are built, and the foreground search over it. Pure. */
import { COLOR_ROLES, contrastRatio, type ColorRole } from '@right-label/core';
import { isBrandChromatic, opaqueHex, parseCssColor } from './color-values.js';
import type { DiscoveredVariable, ParsedColor, RulePairing, UsageStats } from './model.js';
import { isSemanticName, nameLayer } from './name-hints.js';
import type { RoleSources } from './roles.js';

export const BRAND_ROLES: readonly ColorRole[] = ['primary', 'secondary', 'accent'];

export interface Draft {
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

export type Drafts = Partial<Record<ColorRole, Draft>>;

export function draftsFor(sources: RoleSources): Drafts {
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
export function quietMember(variable: DiscoveredVariable, drafts: Drafts): Draft | null {
  for (const role of ['secondary', 'accent'] as const) {
    const draft = drafts[role];
    if (!draft?.quiet || variable.baseScope || !ROLE_IN_SELECTOR[role]?.test(variable.scope)) continue;
    if (opaqueHex(variable.hex) === opaqueHex(draft.source.hex) && !isSemanticName(variable.name)) return draft;
  }
  return null;
}

/** Sources that may bind by value: chromatic brand roles, and the exact neutral surface/text colours. */
export function valueSources(drafts: Drafts): RoleSources {
  const sources: RoleSources = {};
  for (const role of COLOR_ROLES) {
    const draft = drafts[role];
    if (draft && (draft.chromatic || !BRAND_ROLES.includes(role))) sources[role] = draft.source;
  }
  return sources;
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
export function controlled(draft: Draft): Set<string> {
  const set = new Set<string>([opaqueHex(draft.source.hex)]);
  for (const literal of draft.literals) set.add(opaqueHex(literal));
  for (const variable of draft.variables) set.add(opaqueHex(variable.hex));
  return set;
}

/** The colour the host writes on a role: measured first, then rule pairs, then a named variable. */
export function findForeground(draft: Draft, usage: UsageStats, pairings: readonly RulePairing[]): string | null {
  const painted = controlled(draft);
  const measured = new Map<string, number>();
  for (const [background, texts] of usage.onColor) {
    if (!painted.has(opaqueHex(background))) continue;
    for (const [text, area] of texts) measured.set(text, (measured.get(text) ?? 0) + area);
  }
  const fromUsage = topKey(measured);
  if (fromUsage !== null) return fromUsage;
  const paired = new Map<string, number>();
  for (const pairing of pairings) {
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

/** Text pairs kept per role (`RoleBinding.textOn`). */
const MAX_TEXT_PAIRS = 4;
/** Below this contrast the host's own pair is not readable text worth keeping readable. */
const READABLE = 3;

/**
 * Where the host writes a chromatic brand role as text: each chromatic
 * colour of the role's ramp painted as text (not a white or black label the
 * ramp happens to hold), on the opaque colour measured behind it,
 * heaviest first, at most 4, readable (>= 3:1) on the host. Backdrops in the
 * role's own ramp are left out: a ramp mapped as one keeps its order. Grey
 * roles bind by name and are placed where they fill (`placeOnBackgrounds`),
 * so they record none.
 */
export function textPairs(draft: Draft, usage: UsageStats): { text: string; background: string }[] {
  if (!draft.chromatic) return [];
  const painted = controlled(draft);
  const pairs: { text: string; background: string; area: number }[] = [];
  for (const [background, texts] of usage.onColor) {
    const behind = usage.entries.get(background) ?? parseCssColor(background);
    if (!behind || behind.color.alpha < 1 || painted.has(opaqueHex(background))) continue;
    for (const [text, area] of texts) {
      const fore = usage.entries.get(text);
      if (!fore || fore.color.alpha < 1 || !isBrandChromatic(fore.color) || !painted.has(opaqueHex(text))) continue;
      if (contrastRatio(fore.color, behind.color) < READABLE) continue;
      pairs.push({ text: opaqueHex(text), background: opaqueHex(background), area });
    }
  }
  return pairs
    .sort((a, b) => b.area - a.area)
    .slice(0, MAX_TEXT_PAIRS)
    .map(({ text, background }) => ({ text, background }));
}

/** Scopes (selectors) in which a background-side variable carries a role colour. */
export function paintedScopes(drafts: Drafts): Map<string, ColorRole> {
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

