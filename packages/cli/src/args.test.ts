import { describe, expect, it } from 'vitest';
import { parseCommand } from './args.js';
import { CliError } from './errors.js';

describe('parseCommand', () => {
  it('parses scan with defaults and options', () => {
    expect(parseCommand(['scan', 'http://localhost:3000/'])).toEqual({
      kind: 'scan',
      urls: ['http://localhost:3000/'],
      out: 'token-map.json',
      force: false,
      page: { viewport: { width: 1440, height: 900 }, timeoutMs: 45000 },
    });
    const command = parseCommand(['scan', 'https://a/', 'https://a/b', '--out', '-', '--viewport', '390x844', '--wait', 'main', '--storage-state', 'auth.json']);
    expect(command).toMatchObject({ urls: ['https://a/', 'https://a/b'], out: '-', page: { viewport: { width: 390, height: 844 }, wait: 'main', storageState: 'auth.json' } });
  });

  it('parses check', () => {
    expect(parseCommand(['check', 'http://a/', '--map', 'm.json', '--json', '--strict'])).toMatchObject({ kind: 'check', map: 'm.json', json: true, strict: true });
  });

  it('answers help and version', () => {
    expect(parseCommand([])).toEqual({ kind: 'help' });
    expect(parseCommand(['scan', '--help'])).toEqual({ kind: 'help' });
    expect(parseCommand(['--version'])).toEqual({ kind: 'version' });
  });

  it.each([
    [['deploy']],
    [['scan']],
    [['scan', 'file:///etc/passwd']],
    [['scan', 'http://user:secret@a/']],
    [['scan', 'http://a/', '--viewport', 'big']],
    [['scan', 'http://a/', '--map', 'x.json']],
    [['check', 'http://a/']],
    [['check', 'http://a/', '--map', 'm.json', '--out', 'x']],
    [['check', 'http://a/', '--map', 'm.json', '--bogus']],
    [['check', 'http://a/', '--map', 'm.json', '--timeout', '5']],
  ])('rejects %j', (argv) => {
    expect(() => parseCommand(argv)).toThrow(CliError);
  });

  it('never echoes URL credentials', () => {
    expect(() => parseCommand(['scan', 'http://user:secret@a/'])).toThrow(/^(?!.*secret)/);
  });
});
