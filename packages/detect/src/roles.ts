/** Picks each role's source colour from name hints and real usage. Pure. */
import type { ColorRole } from '@right-label/core';
import { hueDistance, isChromatic, RAMP_HUE_TOLERANCE } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, UsageEntry, UsageStats } from './model.js';
import { classifyName, isSemanticName, isSemanticSelector } from './name-hints.js';
import { brandWeight } from './usage.js';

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
/** Unnamed secondary/accent colours must differ from primary by at least this hue angle. */
const DISTINCT_HUE = 30;
/** ...and carry at least this share of the page's chromatic usage. */
const CLUSTER_SHARE = 0.08;
const CLUSTER_CHROMA = 0.06;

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

function best(candidates: ReadonlyMap<string, Named> | undefined): Named | null {
  let top: Named | null = null;
  for (const candidate of candidates?.values() ?? []) {
    if (!top || candidate.score > top.score) top = candidate;
  }
  return top;
}

/**
 * Hexes that read as status colours (error red, success green): most of their
 * evidence, by variable name, variable scope or literal selector, is semantic.
 */
export function semanticHexes(input: Pick<RoleInput, 'variables' | 'literals'>): Set<string> {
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
  return semantic;
}

function chromaticEntries(input: RoleInput, minChroma: number): UsageEntry[] {
  const semantic = semanticHexes(input);
  return [...input.usage.entries.values()].filter(
    (entry) => isChromatic(entry.color, minChroma) && entry.color.alpha >= 0.5 && !semantic.has(entry.hex),
  );
}

function share(value: number, total: number): number {
  return total > 0 ? value / total : 0;
}

function pickPrimary(input: RoleInput, named: ReadonlyMap<string, Named> | undefined): ParsedColor | null {
  const entries = chromaticEntries(input, 0.04);
  const sum = (pick: (entry: UsageEntry) => number): number => entries.reduce((total, e) => total + pick(e), 0);
  const totals = {
    interactive: sum((e) => e.interactiveBackgroundArea),
    interactiveText: sum((e) => e.interactiveTextArea),
    background: sum((e) => e.backgroundArea),
  };
  const scores = new Map<string, Named>();
  for (const candidate of named?.values() ?? []) {
    // A named colour that buttons are actually painted with is confirmed, whatever its chroma.
    const painted = (input.usage.entries.get(candidate.hex)?.interactiveBackgroundArea ?? 0) > 0;
    scores.set(candidate.hex, { ...candidate, score: candidate.score + (painted ? NAME_CONFIRMED : 0) });
  }
  for (const entry of entries) {
    const usage =
      0.6 * share(entry.interactiveBackgroundArea, totals.interactive) +
      0.2 * share(entry.interactiveTextArea, totals.interactiveText) +
      0.2 * share(entry.backgroundArea, totals.background);
    const existing = scores.get(entry.hex);
    scores.set(entry.hex, { color: entry.color, hex: entry.hex, score: (existing?.score ?? 0) + usage });
  }
  const top = best(scores);
  return top && top.score >= PRIMARY_THRESHOLD ? { color: top.color, hex: top.hex } : null;
}

interface Cluster extends ParsedColor {
  weight: number;
}

/** Groups chromatic usage by hue, heaviest colour of each group first. */
export function hueClusters(entries: readonly UsageEntry[]): Cluster[] {
  const clusters: Cluster[] = [];
  const sorted = [...entries].sort((a, b) => brandWeight(b) - brandWeight(a));
  for (const entry of sorted) {
    const weight = brandWeight(entry);
    if (weight <= 0) continue;
    const home = clusters.find((c) => hueDistance(c.color.h, entry.color.h) <= RAMP_HUE_TOLERANCE);
    if (home) home.weight += weight;
    else clusters.push({ color: entry.color, hex: entry.hex, weight });
  }
  return clusters.sort((a, b) => b.weight - a.weight);
}

function pickNeutral(measured: ParsedColor | null, named: ReadonlyMap<string, Named> | undefined): ParsedColor | null {
  if (measured) return measured;
  const top = best(named);
  return top ? { color: top.color, hex: top.hex } : null;
}

/** The colour most text is set in, when one colour carries at least half of it. */
function dominantText(usage: UsageStats): ParsedColor | null {
  let total = 0;
  let top: UsageEntry | null = null;
  for (const entry of usage.entries.values()) {
    total += entry.textArea;
    if (!top || entry.textArea > top.textArea) top = entry;
  }
  return top && total > 0 && top.textArea / total >= 0.5 ? { color: top.color, hex: top.hex } : null;
}

/**
 * Decides which colour stands for each role. A role is left out when neither
 * a name nor measured usage supports it.
 */
export function selectRoleSources(input: RoleInput): RoleSources {
  const named = namedCandidates(input.variables);
  const sources: RoleSources = {};

  const primary = pickPrimary(input, named.get('primary'));
  if (primary) sources.primary = primary;

  const taken: ParsedColor[] = primary ? [primary] : [];
  for (const role of ['secondary', 'accent'] as const) {
    const top = best(named.get(role));
    if (top && top.hex !== primary?.hex) {
      sources[role] = { color: top.color, hex: top.hex };
      taken.push(top);
    }
  }

  const all = hueClusters(chromaticEntries(input, 0.04));
  const total = all.reduce((sum, cluster) => sum + cluster.weight, 0);
  const free = hueClusters(chromaticEntries(input, CLUSTER_CHROMA)).filter(
    (cluster) =>
      share(cluster.weight, total) >= CLUSTER_SHARE &&
      taken.every((t) => !isChromatic(t.color) || hueDistance(t.color.h, cluster.color.h) >= DISTINCT_HUE),
  );
  for (const role of ['secondary', 'accent'] as const) {
    if (sources[role] || !primary) continue;
    const next = free.shift();
    if (next) sources[role] = { color: next.color, hex: next.hex };
  }

  const surface = pickNeutral(input.usage.pageBackground, named.get('surface'));
  if (surface) sources.surface = surface;
  const text = pickNeutral(dominantText(input.usage) ?? input.usage.bodyText, named.get('text'));
  if (text && text.hex !== surface?.hex) sources.text = text;
  return sources;
}
