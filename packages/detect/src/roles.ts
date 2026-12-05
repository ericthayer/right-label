/** Picks each role's source colour from name hints and real usage. Pure. */
import type { ColorRole } from '@right-label/core';
import { brandEntries, clusterScores, declaredHexes, hueClusters, type Cluster } from './clusters.js';
import { hueDistance, isBrandChromatic, opaqueHex } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, UsageStats } from './model.js';
import { classifyName, isSemanticName, isSemanticSelector } from './name-hints.js';
import { isContextual } from './usage.js';

export { hueClusters } from './clusters.js';

export interface RoleInput {
  readonly variables: readonly DiscoveredVariable[];
  readonly literals: ReadonlyMap<string, LiteralUse>;
  readonly usage: UsageStats;
}

export type RoleSources = Partial<Record<ColorRole, ParsedColor>>;

/** A candidate must reach this combined score to become primary. */
const PRIMARY_THRESHOLD = 0.25;
/** Added to a name-hinted primary that is also painted on interactive elements. */
const NAME_CONFIRMED = 0.5;
/** Unnamed secondary/accent colours must differ from every taken hue by at least this angle. */
const DISTINCT_HUE = 30;
/** ...carry at least this share of the page's chromatic usage... */
const CLUSTER_SHARE = 0.08;
/** ...have at least this chroma (OKLCH)... */
const CLUSTER_CHROMA = 0.06;
/** ...and be painted on at least this many interactive elements: decoration alone is not a role. */
const CLUSTER_CONTROLS = 3;

interface Named extends ParsedColor {
  readonly score: number;
}

/** How much a declaration's scope says about the page as rendered now. */
function scopeFactor(variable: DiscoveredVariable): number {
  if (variable.active) return 1;
  if (variable.inactive) return 0.3;
  return variable.baseScope ? 0.8 : 0.4;
}

/** Best name-hinted colour per role, by hex. Only `base` hints nominate a source. */
export function namedCandidates(variables: readonly DiscoveredVariable[]): Map<ColorRole, Map<string, Named>> {
  const out = new Map<ColorRole, Map<string, Named>>();
  for (const variable of variables) {
    const hint = classifyName(variable.name);
    if (!hint || hint.kind !== 'base') continue;
    const score = hint.strength * scopeFactor(variable);
    const forRole = out.get(hint.role) ?? new Map<string, Named>();
    const existing = forRole.get(variable.hex);
    if (!existing || existing.score < score) {
      forRole.set(variable.hex, { color: variable.color, hex: variable.hex, score });
    }
    out.set(hint.role, forRole);
  }
  return out;
}

function best(candidates: Iterable<Named>): Named | null {
  let top: Named | null = null;
  for (const candidate of candidates) {
    if (!top || candidate.score > top.score) top = candidate;
  }
  return top;
}

/**
 * Hexes that read as status colours (error red, success green) or as code
 * highlighting: most of their evidence, by variable name, variable scope or
 * literal selector, is semantic, or most of their painted area sits inside
 * status UI or code samples.
 */
export function semanticHexes(input: Pick<RoleInput, 'variables' | 'literals'> & { readonly usage?: UsageStats }): Set<string> {
  const evidence = new Map<string, { semantic: number; other: number }>();
  const note = (hex: string, semantic: boolean): void => {
    const entry = evidence.get(hex) ?? { semantic: 0, other: 0 };
    if (semantic) entry.semantic++;
    else entry.other++;
    evidence.set(hex, entry);
  };
  for (const variable of input.variables) {
    note(variable.hex, isSemanticName(variable.name) || isSemanticSelector(variable.scope));
  }
  for (const literal of input.literals.values()) note(literal.hex, literal.semanticOnly);
  const semantic = new Set<string>();
  for (const [hex, entry] of evidence) {
    if (entry.semantic > entry.other) semantic.add(hex);
  }
  for (const entry of input.usage?.entries.values() ?? []) {
    if (isContextual(entry)) semantic.add(entry.hex);
  }
  return semantic;
}

/**
 * A grey can only be told to be a brand colour by usage: a neutral named
 * candidate counts only when interactive elements are painted with it. With
 * no usage at all (no layout), names are all there is to go on.
 */
function confirmed(candidate: ParsedColor, usage: UsageStats): boolean {
  if (isBrandChromatic(candidate.color) || usage.entries.size === 0) return true;
  return (usage.entries.get(candidate.hex)?.interactiveCount ?? 0) > 0;
}

function pickPrimary(input: RoleInput, named: ReadonlyMap<string, Named> | undefined, clusters: readonly Cluster[]): ParsedColor | null {
  const scores = new Map<string, Named>();
  for (const candidate of named?.values() ?? []) {
    if (!confirmed(candidate, input.usage)) continue;
    const painted = (input.usage.entries.get(candidate.hex)?.interactiveBackgroundArea ?? 0) > 0;
    scores.set(candidate.hex, { ...candidate, score: candidate.score + (painted ? NAME_CONFIRMED : 0) });
  }
  for (const [cluster, usage] of clusterScores(clusters)) {
    // Usage alone nominates only a colour the page uses on controls and a stylesheet declares.
    if (cluster.declared && cluster.interactiveBackground + cluster.interactiveText > 0) {
      const existing = scores.get(cluster.hex);
      scores.set(cluster.hex, { color: cluster.color, hex: cluster.hex, score: (existing?.score ?? 0) + usage });
    }
    // A named colour inside the cluster is backed by the whole ramp's usage.
    for (const member of cluster.members) {
      const name = member.hex === cluster.hex ? undefined : scores.get(member.hex);
      if (name && named?.has(member.hex)) scores.set(member.hex, { ...name, score: name.score + usage });
    }
  }
  const top = best(scores.values());
  return top && top.score >= PRIMARY_THRESHOLD ? { color: top.color, hex: top.hex } : null;
}

function pickNeutral(measured: ParsedColor | null, named: ReadonlyMap<string, Named> | undefined): ParsedColor | null {
  if (measured) return measured;
  const top = best(named?.values() ?? []);
  return top ? { color: top.color, hex: top.hex } : null;
}

/** The colour most text is set in, when one colour carries at least half of it. */
function dominantText(usage: UsageStats): ParsedColor | null {
  let total = 0;
  let top: ParsedColor | null = null;
  let topArea = 0;
  for (const entry of usage.entries.values()) {
    total += entry.textArea;
    if (entry.textArea > topArea) {
      top = entry;
      topArea = entry.textArea;
    }
  }
  return top && total > 0 && topArea / total >= 0.5 ? { color: top.color, hex: top.hex } : null;
}

/** True when `hue` is far enough from every chromatic colour already taken. */
function distinct(color: ParsedColor, taken: readonly ParsedColor[]): boolean {
  return taken.every((t) => !isBrandChromatic(t.color) || hueDistance(t.color.h, color.color.h) >= DISTINCT_HUE);
}

/**
 * Decides which colour stands for each role. A role is left out when neither
 * a name nor measured usage supports it.
 */
export function selectRoleSources(input: RoleInput): RoleSources {
  const named = namedCandidates(input.variables);
  const semantic = semanticHexes(input);
  const declared = declaredHexes(input.variables, input.literals);
  const sources: RoleSources = {};

  const primary = pickPrimary(input, named.get('primary'), hueClusters(brandEntries(input.usage, semantic), declared));
  if (primary) sources.primary = primary;

  const taken: ParsedColor[] = primary ? [primary] : [];
  for (const role of ['secondary', 'accent'] as const) {
    const candidates = [...(named.get(role)?.values() ?? [])].filter((c) => confirmed(c, input.usage));
    const top = best(candidates);
    if (top && opaqueHex(top.hex) !== opaqueHex(primary?.hex ?? '')) {
      sources[role] = { color: top.color, hex: top.hex };
      taken.push(top);
    }
  }

  const all = hueClusters(brandEntries(input.usage, semantic));
  const total = all.reduce((sum, cluster) => sum + cluster.weight, 0);
  const free = hueClusters(brandEntries(input.usage, semantic, CLUSTER_CHROMA), declared).filter(
    (cluster) =>
      total > 0 &&
      cluster.weight / total >= CLUSTER_SHARE &&
      cluster.controls >= CLUSTER_CONTROLS &&
      cluster.declared &&
      distinct(cluster, taken),
  );
  for (const role of ['secondary', 'accent'] as const) {
    if (sources[role] || !primary) continue;
    const next = free.find((cluster) => distinct(cluster, taken));
    if (next) {
      sources[role] = { color: next.color, hex: next.hex };
      taken.push(next);
    }
  }

  const surface = pickNeutral(input.usage.pageBackground, named.get('surface'));
  if (surface) sources.surface = surface;
  const text = pickNeutral(dominantText(input.usage) ?? input.usage.bodyText, named.get('text'));
  if (text && text.hex !== surface?.hex) sources.text = text;
  return sources;
}
