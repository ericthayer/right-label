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

/** The functions the injected bundle exposes as `globalThis.RightLabelCli`. */
export interface PageApi {
  scan(useFetcher: boolean): Promise<ScanReport>;
  probe(request: ProbeRequest, useFetcher: boolean): Promise<PageProbe>;
}

/** Name of the Node-side stylesheet fetcher exposed to the page. */
export const FETCH_BRIDGE = '__rightLabelFetchStylesheet';
/** Global the injected bundle assigns. */
export const PAGE_GLOBAL = 'RightLabelCli';
