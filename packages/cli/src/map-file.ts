/** Reading and writing pinned map files. */
import { readFile, writeFile } from 'node:fs/promises';
import { isTokenMap, type TokenMap } from '@right-label/core';
import { hexOf } from './colors.js';
import { CliError } from './errors.js';

/**
 * CLI-only settings a vendor may add to the map file under `check`. The
 * runtime and core ignore the key; `isTokenMap` accepts extra keys.
 */
export interface CheckSettings {
  /** Hard-coded colours the vendor reviewed and decided are not brand colours. */
  readonly ignoreLiterals: readonly string[];
}

export interface MapFile {
  readonly tokenMap: TokenMap;
  readonly check: CheckSettings;
}

function readSettings(value: unknown, path: string): CheckSettings {
  if (value === undefined) return { ignoreLiterals: [] };
  const ignore: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'ignoreLiterals') : null;
  if (ignore === undefined) return { ignoreLiterals: [] };
  if (!Array.isArray(ignore) || !ignore.every((item): item is string => typeof item === 'string' && hexOf(item) !== null)) {
    throw new CliError(`${path}: check.ignoreLiterals must be an array of CSS colours`);
  }
  return { ignoreLiterals: ignore };
}

/** Parses and validates map file text. */
export function parseMapFile(text: string, path: string): MapFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new CliError(`${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isTokenMap(value)) throw new CliError(`${path} is not a right-label token map (schema version 1)`);
  if (!value.pinned) throw new CliError(`${path} is not pinned; set "pinned": true once it has been reviewed`);
  return { tokenMap: value, check: readSettings(Reflect.get(value, 'check'), path) };
}

export async function readMapFile(path: string): Promise<MapFile> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new CliError(`cannot read ${path}`);
  }
  return parseMapFile(text, path);
}

export function serializeMap(map: TokenMap): string {
  return `${JSON.stringify(map, null, 2)}\n`;
}

/** Writes a map, refusing to overwrite a (possibly hand-reviewed) file unless forced. */
export async function writeMapFile(path: string, map: TokenMap, force: boolean): Promise<void> {
  try {
    // `wx` creates the file or fails if it exists, in one step: no window
    // between a check and the write in which another file could appear.
    await writeFile(path, serializeMap(map), { encoding: 'utf8', flag: force ? 'w' : 'wx' });
  } catch (error) {
    if (!force && (error as NodeJS.ErrnoException | undefined)?.code === 'EEXIST') {
      throw new CliError(`${path} exists and may hold reviewed edits; pass --force to overwrite it, or --out another file and diff`);
    }
    throw error;
  }
}
