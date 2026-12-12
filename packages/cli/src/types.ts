/**
 * Shapes shared by the Node side of the CLI and the bundle it injects into
 * the page. No DOM and no Node APIs here: both sides import this file.
 */
import type { TokenMap } from '@right-label/core';

/** The part of detect's `DetectionStats` the CLI reports. Structurally compatible. */
export interface ScanStats {
  readonly stylesheets: number;
  readonly unreadableStylesheets: number;
  readonly rules: number;
  readonly colorVariables: number;
  readonly sampledElements: number;
  readonly truncated: boolean;
  readonly cappedBindings: number;
  readonly offHueVariables: readonly string[];
  /** Set when detect found no brand role on the page, with why (detect's `DetectionStats.nothingToTheme`). */
  readonly nothingToTheme?: {
    readonly reason: 'neutral' | 'unreachable';
    readonly colors: readonly string[];
  };
}

/** One detection run on one page, as detect's `detectWithReport` returns it. */
export interface ScanReport {
  readonly tokenMap: TokenMap;
  readonly stats: ScanStats;
}

export interface ScannedPage {
  /** The URL as given on the command line. */
  readonly url: string;
  readonly report: ScanReport;
}

/** What `check` asks the page about, taken from the pinned map. */
export interface ProbeRequest {
  readonly variables: readonly { readonly name: string; readonly scope: string }[];
  readonly selectors: readonly string[];
}

export interface VariableObservation {
  readonly name: string;
  readonly scope: string;
  /** Every value the page declares for `name` on exactly `scope`, as authored. Empty: not declared. */
  readonly values: readonly string[];
}

export interface SlotObservation {
  readonly selector: string;
  /** Elements the selector matches; -1 when the browser rejects the selector. */
  readonly matches: number;
  /** Of those, the ones inside a header landmark (`HEADER_LANDMARK`), as the runtime counts header slots. */
  readonly inHeader: number;
  /** Rendered size when exactly one element matches and it has a box. */
  readonly width: number | null;
  readonly height: number | null;
}

export interface PageProbe {
  readonly variables: readonly VariableObservation[];
  readonly slots: readonly SlotObservation[];
  /** Every colour the page declares or paints, canonical hex, sorted. */
  readonly colors: readonly string[];
  readonly unreadableStylesheets: number;
}

/** Everything `check` saw on one page. */
export interface CheckedPage extends ScannedPage {
  readonly probe: PageProbe;
}

/**
 * Stylesheet texts the CLI fetched for the page, by absolute href. `null`:
 * the CLI tried and may not or could not fetch it; do not ask again.
 */
export type StylesheetTexts = Readonly<Record<string, string | null>>;

/** A page-side result plus the cross-origin hrefs it wanted and had no text for. */
export interface WithMissing<T> {
  readonly result: T;
  readonly missing: readonly string[];
}

/** The functions the injected bundle exposes as `globalThis.RightLabelCli`. */
export interface PageApi {
  scan(texts: StylesheetTexts): Promise<WithMissing<ScanReport>>;
  probe(request: ProbeRequest, texts: StylesheetTexts): Promise<WithMissing<PageProbe>>;
}
/** Global the injected bundle assigns. */
export const PAGE_GLOBAL = 'RightLabelCli';
