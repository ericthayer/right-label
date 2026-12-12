/** Picks each role's source colour from name hints and real usage. Pure. */
import type { ColorRole } from '@right-label/core';
import { brandEntries, clusterScores, declaredHexes, hueClusters, type Cluster } from './clusters.js';
import { brandWeight } from './usage.js';
import { hueDistance, isBrandChromatic, opaqueHex } from './color-values.js';
import type { DiscoveredVariable, LiteralUse, ParsedColor, UsageStats } from './model.js';
import { classifyName, isSemanticName, isSemanticSelector } from './name-hints.js';
import { statusVariableHexes } from './status.js';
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
/** ...carry at least this share of the chromatic paint on controls... */
const CLUSTER_SHARE = 0.08;
/** ...have at least this chroma (OKLCH)... */
const CLUSTER_CHROMA = 0.06;
/** ...be painted on at least this many interactive elements: decoration alone is not a role... */
const CLUSTER_CONTROLS = 3;
/** ...paint at least this share of what the primary's ramp paints on controls... */
const PRIMARY_SHARE = 0.25;
/** Hues besides the primary's, each on >= CLUSTER_CONTROLS controls, from which on the page shows a palette, not roles. */
const PALETTE_HUES = 4;
/** ...and no more than this share of that paint may sit on severity or palette variant controls (`p-button-help`). */
const VARIANT_SHARE = 0.5;
/** ...and the last hue taken must outweigh the first one left out by this factor: one swatch of a palette demo is not a role. */
const STAND_OUT = 1.5;

interface Named extends ParsedColor {
  readonly score: number;
  /** True when a declaration of it applies to the page now (active, or a document-wide scope). */
  readonly applied?: boolean;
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
    const applied = variable.active || (variable.baseScope && !variable.inactive);
    const forRole = out.get(hint.role) ?? new Map<string, Named>();
    const existing = forRole.get(variable.hex);
    if (!existing || existing.score < score) {
      forRole.set(variable.hex, { color: variable.color, hex: variable.hex, score, applied: applied || existing?.applied === true });
    } else if (applied && existing.applied !== true) {
      forRole.set(variable.hex, { ...existing, applied: true });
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
 * Whether a named candidate may stand for its role. A grey can only be told
 * to be a brand colour by usage, and so can a colour declared only in a
 * scope that does not apply now (`.theme-blue { --accent }` on a page that
 * is not blue): either counts only when interactive elements are painted
 * with it. With no usage at all (no layout), names are all there is.
 */
function confirmed(candidate: Named, usage: UsageStats): boolean {
  if (usage.entries.size === 0) return true;
  if (isBrandChromatic(candidate.color) && candidate.applied !== false) return true;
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

/** Area a cluster paints on controls (backgrounds and text): what a secondary or accent is for. */
function controlPaint(cluster: Cluster): number {
  return cluster.interactiveBackground + cluster.interactiveText;
}

/** True when `cluster` is the primary's own ramp. */
function sameRamp(cluster: Cluster, home: Cluster | undefined): boolean {
  return home !== undefined && cluster.members.some((member) => home.members.some((m) => opaqueHex(m.hex) === opaqueHex(member.hex)));
}

function ratio(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

/**
 * Secondary and accent from usage alone, for roles no name nominated. A
 * secondary or accent is a colour the page acts with, so every test is on
 * paint on controls (button fills and link text outside code and status UI):
 * a hue that mostly paints illustrations, hero bands, charts or tinted panels
 * is decoration, however much of the page it covers. A cluster qualifies
 * with chroma >= 0.06, >= 3 interactive elements, a stylesheet declaration,
 * a hue >= 30 degrees from every role taken, >= 8% of the page's paint on
 * controls and >= 25% of what the primary ramp paints on them. The free roles
 * take the heaviest such hues in order, and the last one taken must paint
 * >= 1.5x as much on controls as the first qualifying hue left out: one
 * swatch of a palette demo is not a role. When four or more hues besides the
 * primary's are each painted on >= 3 controls, the page shows a palette
 * (component variants, social sign-in buttons) and no hue is taken. Under
 * a grey primary the ramp test is skipped. Status and code colours never
 * qualify (they are excluded before clustering). A hue whose representative a status variable carries
 * (`--fg-error: var(--red-600)` makes the red scale the error scale) is ranked
 * like any other, so it can still show that the page is a palette demo, but
 * is never taken: the role stays empty rather than going to the next hue.
 * Nor is a hue painted mostly (> 50% of its paint on controls) on controls
 * marked as a severity or palette variant that is not a brand role
 * (PrimeNG's purple `p-button-help`, `data-palette="pink"`): it shows the
 * component's palette, not the host's roles. Unlike a status scale it is
 * left out before ranking, so the role can go to the next hue.
 */
function unnamedRoles(
  input: RoleInput,
  semantic: ReadonlySet<string>,
  declared: ReadonlySet<string>,
  primary: ParsedColor,
  taken: ParsedColor[],
  sources: RoleSources,
): RoleSources {
  const all = hueClusters(brandEntries(input.usage, semantic));
  const home = all.find((cluster) => cluster.members.some((m) => opaqueHex(m.hex) === opaqueHex(primary.hex)));
  const total = all.reduce((sum, cluster) => sum + controlPaint(cluster), 0);
  const share = (cluster: Cluster): number => ratio(controlPaint(cluster), total);
  // A grey primary has no ramp to measure against: the share of the page stands in.
  const relative = (cluster: Cluster): number => (home ? ratio(controlPaint(cluster), controlPaint(home)) : share(cluster));
  const candidates = hueClusters(brandEntries(input.usage, semantic, CLUSTER_CHROMA), declared);
  // Buttons in many hues are a palette on show (a component demo, social sign-in buttons), not roles.
  const onControls = candidates.filter((cluster) => cluster.controls >= CLUSTER_CONTROLS && !sameRamp(cluster, home));
  if (onControls.length >= PALETTE_HUES) return {};
  const free = candidates
    .filter(
      (cluster) =>
        share(cluster) >= CLUSTER_SHARE &&
        (!home || relative(cluster) >= PRIMARY_SHARE) &&
        cluster.controls >= CLUSTER_CONTROLS &&
        cluster.variant <= VARIANT_SHARE * controlPaint(cluster) &&
        cluster.declared,
    )
    .sort((a, b) => relative(b) - relative(a));
  const roles = (['secondary', 'accent'] as const).filter((role) => !sources[role]);
  const picks: Cluster[] = [];
  let leftover: Cluster | undefined;
  for (const cluster of free) {
    if (!distinct(cluster, [...taken, ...picks])) continue;
    if (picks.length < roles.length) picks.push(cluster);
    else {
      leftover = cluster;
      break;
    }
  }
  // The last hue taken must outweigh the first one left out, or it is one swatch of many.
  while (picks.length > 0 && leftover && relative(picks[picks.length - 1] as Cluster) < STAND_OUT * relative(leftover)) {
    leftover = picks.pop();
  }
  // A status scale still competes (it shows the page is a palette demo), but never becomes the role itself.
  const status = statusVariableHexes(input.variables);
  const found: RoleSources = {};
  picks.filter((cluster) => !status.has(cluster.hex)).forEach((cluster, i) => {
    const role = roles[i];
    if (role) found[role] = { color: cluster.color, hex: cluster.hex };
    taken.push(cluster);
  });
  return found;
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

  if (primary) Object.assign(sources, unnamedRoles(input, semantic, declared, primary, taken, sources));

  const surface = pickNeutral(input.usage.pageBackground, named.get('surface'));
  if (surface) sources.surface = surface;
  const text = pickNeutral(dominantText(input.usage) ?? input.usage.bodyText, named.get('text'));
  if (text && text.hex !== surface?.hex) sources.text = text;
  return sources;
}

/**
 * Why a page has nothing auto mode can theme, when no brand role was found.
 * `neutral`: no chromatic colour a stylesheet declares paints the page
 * (black-and-white designs such as Tailwind Catalyst). `unreachable`: the
 * page's heaviest brand-looking colour is painted only by HTML attributes or
 * inline styles (Hacker News' `bgcolor="#ff6600"`), which rewriting
 * stylesheets cannot reach; `colors` lists such colours, heaviest first.
 */
export interface NothingToTheme {
  readonly reason: 'neutral' | 'unreachable';
  /** Chromatic colours the page paints that no stylesheet declares, heaviest first, at most 3. */
  readonly colors: readonly string[];
}

const MAX_UNREACHABLE_COLORS = 3;

/** Null when `sources` holds a brand role; otherwise why nothing can be themed. */
export function nothingToTheme(input: RoleInput, sources: RoleSources): NothingToTheme | null {
  if (sources.primary || sources.secondary || sources.accent) return null;
  const declared = declaredHexes(input.variables, input.literals);
  const chromatic = brandEntries(input.usage, semanticHexes(input))
    .filter((entry) => brandWeight(entry) > 0)
    .sort((a, b) => brandWeight(b) - brandWeight(a));
  const unreachable = chromatic.filter((entry) => !declared.has(opaqueHex(entry.hex)));
  const heaviest = chromatic[0];
  const reason = heaviest !== undefined && !declared.has(opaqueHex(heaviest.hex)) ? 'unreachable' : 'neutral';
  return { reason, colors: unreachable.slice(0, MAX_UNREACHABLE_COLORS).map((entry) => opaqueHex(entry.hex)) };
}
