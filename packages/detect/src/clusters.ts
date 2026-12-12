/** Groups measured colour usage into hue ramps and scores them as brand evidence. Pure. */
import { hueDistance, isBrandChromatic, opaqueHex, RAMP_HUE_TOLERANCE } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, UsageEntry, UsageStats } from './model.js';
import { brandWeight, isContextual } from './usage.js';

/** One hue ramp of the page's chromatic usage. */
export interface Cluster extends ParsedColor {
  /** Members, heaviest first. */
  readonly members: readonly UsageEntry[];
  readonly weight: number;
  readonly interactiveBackground: number;
  readonly interactiveText: number;
  readonly background: number;
  /** Interactive elements painting any member. */
  readonly controls: number;
  /** Of `interactiveBackground + interactiveText`, the part painted on severity or palette variant controls. */
  readonly variant: number;
  /** True when a stylesheet declares one of the members, so the runtime can theme it. */
  readonly declared: boolean;
}

/**
 * Opaque hexes some stylesheet declares, as a literal or a variable value.
 * Colours only an HTML attribute (`bgcolor`) or the UA stylesheet paints
 * cannot be themed by rewriting stylesheets, so they never nominate a role.
 */
export function declaredHexes(variables: readonly DiscoveredVariable[], literals: ReadonlyMap<string, LiteralUse>): Set<string> {
  const set = new Set<string>();
  for (const variable of variables) set.add(opaqueHex(variable.hex));
  for (const literal of literals.values()) set.add(opaqueHex(literal.hex));
  return set;
}

/**
 * Usage entries that may stand for a brand colour: a hue (not a grey or
 * tinted grey), mostly opaque, not a status colour, and not painted mostly
 * inside code samples or status UI.
 */
export function brandEntries(usage: UsageStats, excluded: ReadonlySet<string>, minChroma = 0): UsageEntry[] {
  return [...usage.entries.values()].filter(
    (entry) =>
      isBrandChromatic(entry.color) &&
      entry.color.c >= minChroma &&
      entry.color.alpha >= 0.5 &&
      !excluded.has(entry.hex) &&
      !isContextual(entry),
  );
}

/** The member a ramp is best known by: the one controls are painted with most. */
function representative(members: readonly UsageEntry[]): UsageEntry | undefined {
  const control = (entry: UsageEntry): number => 2 * entry.interactiveBackgroundArea + entry.interactiveTextArea;
  return [...members].sort((a, b) => control(b) - control(a) || brandWeight(b) - brandWeight(a))[0];
}

/** Groups entries by hue around the heaviest colour of each group. Heaviest cluster first. */
export function hueClusters(entries: readonly UsageEntry[], declared: ReadonlySet<string> = new Set()): Cluster[] {
  const groups: UsageEntry[][] = [];
  const sorted = [...entries].sort((a, b) => brandWeight(b) - brandWeight(a));
  for (const entry of sorted) {
    if (brandWeight(entry) <= 0) continue;
    const home = groups.find((group) => hueDistance(group[0]?.color.h ?? 0, entry.color.h) <= RAMP_HUE_TOLERANCE);
    if (home) home.push(entry);
    else groups.push([entry]);
  }
  const clusters: Cluster[] = [];
  for (const members of groups) {
    const rep = representative(members);
    if (!rep) continue;
    const sum = (pick: (entry: UsageEntry) => number): number => members.reduce((total, entry) => total + pick(entry), 0);
    clusters.push({
      color: rep.color,
      hex: rep.hex,
      members,
      // Area painted inside status UI or code samples is no evidence for a brand role.
      weight: sum((e) => Math.max(0, brandWeight(e) - e.codeArea - e.statusArea)),
      interactiveBackground: sum((e) => e.interactiveBackgroundArea),
      interactiveText: sum((e) => e.interactiveTextArea),
      background: sum((e) => e.backgroundArea),
      controls: sum((e) => e.interactiveCount),
      variant: sum((e) => e.variantArea),
      declared: members.some((entry) => declared.has(opaqueHex(entry.hex))),
    });
  }
  return clusters.sort((a, b) => b.weight - a.weight);
}

/** Evidence channels a primary is scored on, and their weights. */
const CHANNELS: readonly { readonly weight: number; readonly pick: (cluster: Cluster) => number }[] = [
  { weight: 0.6, pick: (cluster) => cluster.interactiveBackground },
  { weight: 0.2, pick: (cluster) => cluster.interactiveText },
  { weight: 0.2, pick: (cluster) => cluster.background },
];

/**
 * Each cluster's share of the page's chromatic usage, 0..1: interactive
 * backgrounds 0.6, interactive text 0.2, any background 0.2. Channels the
 * page does not use at all (a link-only page has no coloured buttons) are
 * left out and the remaining weights renormalised, so a dominant link
 * colour can still reach the primary threshold.
 */
export function clusterScores(clusters: readonly Cluster[]): Map<Cluster, number> {
  const totals = CHANNELS.map((channel) => clusters.reduce((sum, cluster) => sum + channel.pick(cluster), 0));
  const weightSum = CHANNELS.reduce((sum, channel, i) => sum + ((totals[i] ?? 0) > 0 ? channel.weight : 0), 0);
  const scores = new Map<Cluster, number>();
  for (const cluster of clusters) {
    let score = 0;
    CHANNELS.forEach((channel, i) => {
      const total = totals[i] ?? 0;
      if (total > 0) score += (channel.weight * channel.pick(cluster)) / total;
    });
    scores.set(cluster, weightSum > 0 ? score / weightSum : 0);
  }
  return scores;
}
