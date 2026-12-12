/**
 * The programmatic surface of `@right-label/cli`. The command line
 * (`right-label scan` / `check`) is the main interface; these exports cover
 * the pinned map file and the shape of `check --json` output (docs/api.md).
 */
export { parseMapFile, readMapFile, serializeMap, type CheckSettings, type MapFile } from './map-file.js';
export type { DriftCode, Finding } from './drift.js';
export type { CheckSummary } from './report.js';
export type { ExitCode } from './cli.js';
