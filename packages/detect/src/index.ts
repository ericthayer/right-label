import { SCHEMA_VERSION, type LogoSlot, type TokenMap } from '@right-label/core';
import { analyze } from './analyze.js';
import { findLogoSlots } from './logo-dom.js';
import { collectSamples, readActiveValues } from './sample-dom.js';
import { collectRules } from './stylesheets.js';

export interface DetectOptions {
  /**
   * Returns the text of a stylesheet the page cannot read itself
   * (cross-origin without CORS). The extension supplies this; the npm path
   * usually cannot, and those sheets are then skipped.
   */
  readonly fetchStylesheet?: (href: string) => Promise<string>;
}

/** How much of the page a detection run actually saw. */
export interface DetectionStats {
  /** Stylesheets found, including imported ones. */
  readonly stylesheets: number;
  /** Stylesheets that could not be read and are not reflected in the map. */
  readonly unreadableStylesheets: number;
  readonly rules: number;
  readonly colorVariables: number;
  readonly sampledElements: number;
  /** True when a work cap cut the scan short on a very large page, or a role's bindings were capped. */
  readonly truncated: boolean;
  /**
   * Variable bindings and literals left out of a role by the per-role caps
   * (after identical declarations repeated across scopes were collapsed).
   */
  readonly cappedBindings: number;
  /**
   * Variables named for a brand role whose colour lies outside that role's
   * ramp (another hue, or any hue under a grey source), as `name@scope`, at
   * most 20. They are not bound to the role their name suggests.
   */
  readonly offHueVariables: readonly string[];
  /**
   * Present when detect found no brand role (primary, secondary or accent),
   * so auto mode changes no brand colour on this page. `reason` says why:
   * `neutral`, the page paints no chromatic colour a stylesheet declares (a
   * black-and-white design); `unreachable`, its brand colour is painted only
   * by HTML attributes (`bgcolor`) or inline styles, which a theme cannot
   * override. `colors` lists such unreachable colours, heaviest first, at
   * most 3. The logo can still be replaced.
   */
  readonly nothingToTheme?: {
    readonly reason: 'neutral' | 'unreachable';
    readonly colors: readonly string[];
  };
}

export interface DetectionReport {
  readonly tokenMap: TokenMap;
  readonly stats: DetectionStats;
}

const EMPTY_STATS: DetectionStats = {
  stylesheets: 0,
  unreadableStylesheets: 0,
  rules: 0,
  colorVariables: 0,
  sampledElements: 0,
  truncated: false,
  cappedBindings: 0,
  offHueVariables: [],
};

function emptyMap(logoSlots: readonly LogoSlot[]): TokenMap {
  return { version: SCHEMA_VERSION, pinned: false, roles: {}, logoSlots, coverage: 0 };
}

async function run(root: Document, options: DetectOptions): Promise<DetectionReport> {
  const sampled = await collectSamples(root);
  const collected = await collectRules(root, options, sampled.shadowRoots);
  const analysis = analyze({
    rules: collected.rules,
    samples: sampled.samples,
    page: sampled.page,
    readActiveValues: (names) => readActiveValues(root, names),
  });
  const capped = analysis.binding.cappedVariables + analysis.binding.cappedLiterals;
  return {
    tokenMap: {
      version: SCHEMA_VERSION,
      pinned: false,
      roles: analysis.roles,
      logoSlots: findLogoSlots(root),
      coverage: analysis.coverage,
    },
    stats: {
      stylesheets: collected.sheets,
      unreadableStylesheets: collected.unreadableSheets,
      rules: collected.rules.length,
      colorVariables: analysis.colorVariables,
      sampledElements: sampled.samples.length,
      truncated: collected.truncated || sampled.truncated || capped > 0,
      cappedBindings: capped,
      offHueVariables: analysis.binding.offHueNamed.slice(0, 20),
      ...(analysis.nothingToTheme ? { nothingToTheme: analysis.nothingToTheme } : {}),
    },
  };
}

/**
 * Like `detectTokenMap`, and also reports how much of the page was readable,
 * so callers can tell a thin map from a thin page. Never rejects.
 */
export async function detectWithReport(root: Document, options: DetectOptions = {}): Promise<DetectionReport> {
  try {
    return await run(root, options);
  } catch {
    return { tokenMap: emptyMap(detectLogoSlots(root)), stats: EMPTY_STATS };
  }
}

/** Scans a live document and describes how it expresses colour and logos. */
export async function detectTokenMap(root: Document, options: DetectOptions = {}): Promise<TokenMap> {
  return (await detectWithReport(root, options)).tokenMap;
}

/** Ranked logo candidates, best first. Exposed for the studio's slot picker. */
export function detectLogoSlots(root: Document): readonly LogoSlot[] {
  return findLogoSlots(root);
}
