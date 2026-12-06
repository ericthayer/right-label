import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Session } from './browser.js';
import { run, type Io } from './cli.js';
import { CliError } from './errors.js';
import { serializeMap } from './map-file.js';
import { checked, cleanProbe, map, scanned } from './test-helpers.js';

function harness(session: Partial<Session> = {}): { io: Io; out: string[]; err: string[]; closed: () => boolean } {
  const out: string[] = [];
  const err: string[] = [];
  let closed = false;
  const io: Io = {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    version: '1.2.3',
    openSession: async () => ({
      scan: async (url) => scanned(url, map()),
      check: async (url) => checked(url),
      close: async () => {
        closed = true;
      },
      ...session,
    }),
  };
  return { io, out, err, closed: () => closed };
}

const tmp = (): string => mkdtempSync(join(tmpdir(), 'rl-cli-'));

describe('run', () => {
  it('scan writes the merged map and prints the review', async () => {
    const path = join(tmp(), 'map.json');
    const h = harness();
    expect(await run(['scan', 'http://a/', 'http://a/b', '--out', path], h.io)).toBe(0);
    expect(JSON.parse(readFileSync(path, 'utf8')).pinned).toBe(true);
    expect(h.out.join('')).toContain('right-label scan: 2 pages');
    expect(h.closed()).toBe(true);
  });

  it('scan --out - puts the map on stdout and the review on stderr', async () => {
    const h = harness();
    expect(await run(['scan', 'http://a/', '--out', '-'], h.io)).toBe(0);
    expect(JSON.parse(h.out.join('')).version).toBe(1);
    expect(h.err.join('')).toContain('Roles');
  });

  it('check exits 0 when clean and 1 on drift', async () => {
    const path = join(tmp(), 'map.json');
    writeFileSync(path, serializeMap(map()));
    const clean = harness();
    expect(await run(['check', 'http://a/', '--map', path], clean.io)).toBe(0);
    expect(clean.out.join('')).toContain('OK: 0 error(s)');
    const drifted = harness({ check: async (url) => checked(url, cleanProbe({ variables: [] })) });
    expect(await run(['check', 'http://a/', '--map', path, '--json'], drifted.io)).toBe(1);
    expect(JSON.parse(drifted.out.join('')).errors).toBe(3);
  });

  it('exits 2 with a message on usage and load errors, and still closes the browser', async () => {
    const usage = harness();
    expect(await run(['check', 'http://a/'], usage.io)).toBe(2);
    expect(usage.err.join('')).toContain('right-label: check needs --map');
    const path = join(tmp(), 'map.json');
    const failing = harness({ scan: async () => Promise.reject(new CliError('cannot load http://a/')) });
    expect(await run(['scan', 'http://a/', '--out', path], failing.io)).toBe(2);
    expect(failing.err.join('')).toContain('cannot load http://a/');
    expect(failing.closed()).toBe(true);
  });

  it('prints help and version', async () => {
    const h = harness();
    await run(['--help'], h.io);
    await run(['--version'], h.io);
    expect(h.out.join('')).toContain('Usage:');
    expect(h.out.at(-1)).toBe('1.2.3\n');
  });
});
