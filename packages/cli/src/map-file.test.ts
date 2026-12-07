import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CliError } from './errors.js';
import { parseMapFile, readMapFile, serializeMap, writeMapFile } from './map-file.js';
import { map } from './test-helpers.js';

describe('map files', () => {
  it('round-trips a pinned map and reads check settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rl-map-'));
    const path = join(dir, 'token-map.json');
    await writeMapFile(path, map(), false);
    expect((await readMapFile(path)).tokenMap).toEqual(map());
    await expect(writeMapFile(path, map(), false)).rejects.toThrow(/--force/);
    await writeMapFile(path, map({ logoSlots: [] }), true);
    expect(JSON.parse(readFileSync(path, 'utf8')).logoSlots).toEqual([]);
    const withSettings = JSON.stringify({ ...map(), check: { ignoreLiterals: ['#123456'] } });
    expect(parseMapFile(withSettings, 'm.json').check.ignoreLiterals).toEqual(['#123456']);
  });

  it.each([
    ['{', /not valid JSON/],
    ['{"version":1}', /not a right-label token map/],
    [JSON.stringify({ ...map(), pinned: false }), /not pinned/],
    [JSON.stringify({ ...map(), check: { ignoreLiterals: ['nope'] } }), /ignoreLiterals/],
  ])('rejects %s', (text, message) => {
    expect(() => parseMapFile(text, 'm.json')).toThrow(CliError);
    expect(() => parseMapFile(text, 'm.json')).toThrow(message);
  });

  it('serializes deterministically with a trailing newline', () => {
    expect(serializeMap(map()).endsWith('}\n')).toBe(true);
  });

  it('reports unreadable files', async () => {
    await expect(readMapFile('/nonexistent/map.json')).rejects.toThrow(/cannot read/);
  });
});
