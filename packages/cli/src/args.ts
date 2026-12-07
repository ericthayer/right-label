/** Command-line parsing. Pure: no I/O. */
import { parseArgs } from 'node:util';
import { CliError } from './errors.js';

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface PageOptions {
  /** Playwright storage-state file for authenticated apps. Read by Playwright only; never printed. */
  readonly storageState?: string;
  readonly viewport: Viewport;
  /** Selector that must be visible before the page is read. */
  readonly wait?: string;
  readonly timeoutMs: number;
}

export type Command =
  | { readonly kind: 'scan'; readonly urls: readonly string[]; readonly out: string; readonly force: boolean; readonly page: PageOptions }
  | {
      readonly kind: 'check';
      readonly urls: readonly string[];
      readonly map: string;
      readonly json: boolean;
      readonly strict: boolean;
      readonly page: PageOptions;
    }
  | { readonly kind: 'help' }
  | { readonly kind: 'version' };

export const USAGE = `Usage:
  right-label scan <url...> [--out token-map.json] [--force] [options]
  right-label check <url...> --map token-map.json [--json] [--strict] [options]

Options:
  --storage-state <file>  Playwright storage state for apps behind a login
  --viewport <WxH>        Viewport size, default 1440x900
  --wait <selector>       Wait until this selector is visible before reading the page
  --timeout <ms>          Per-page navigation and wait timeout, default 45000
  -h, --help              Show this help
  --version               Show the version

scan writes a pinned token map (--out - writes it to stdout) and prints a review summary.
check exits 1 when the running app has drifted from the map, 2 on usage or load errors.
`;

const DEFAULT_VIEWPORT: Viewport = { width: 1440, height: 900 };

function parseViewport(text: string | undefined): Viewport {
  if (text === undefined) return DEFAULT_VIEWPORT;
  const match = /^(\d{2,5})x(\d{2,5})$/i.exec(text.trim());
  if (!match) throw new CliError(`--viewport must look like 1440x900, got "${text}"`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

function parseTimeout(text: string | undefined): number {
  if (text === undefined) return 45_000;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1000 || value > 600_000) throw new CliError('--timeout must be 1000 to 600000 ms');
  return value;
}

function parseUrls(positionals: readonly string[]): string[] {
  if (positionals.length === 0) throw new CliError('give at least one URL');
  return positionals.map((text) => {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      throw new CliError(`not a URL: ${text}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new CliError(`only http(s) URLs are supported: ${text}`);
    if (url.username || url.password) throw new CliError('do not put credentials in the URL; use --storage-state');
    return text;
  });
}

/** Parses `argv` without the node and script entries. */
export function parseCommand(argv: readonly string[]): Command {
  const [name, ...rest] = argv;
  if (name === undefined || name === '-h' || name === '--help' || name === 'help') return { kind: 'help' };
  if (name === '--version') return { kind: 'version' };
  if (name !== 'scan' && name !== 'check') throw new CliError(`unknown command "${name}"`);
  let parsed: RawOptions;
  try {
    parsed = parseOptions(rest);
  } catch (error) {
    throw new CliError(error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  if (values.help) return { kind: 'help' };
  const page: PageOptions = {
    viewport: parseViewport(values.viewport),
    timeoutMs: parseTimeout(values.timeout),
    ...(values['storage-state'] !== undefined ? { storageState: values['storage-state'] } : {}),
    ...(values.wait !== undefined ? { wait: values.wait } : {}),
  };
  const urls = parseUrls(positionals);
  if (name === 'scan') {
    if (values.map !== undefined || values.json || values.strict) throw new CliError('--map, --json and --strict belong to check');
    return { kind: 'scan', urls, out: values.out ?? 'token-map.json', force: values.force ?? false, page };
  }
  if (values.out !== undefined || values.force) throw new CliError('--out and --force belong to scan');
  if (values.map === undefined) throw new CliError('check needs --map <token-map.json>');
  return { kind: 'check', urls, map: values.map, json: values.json ?? false, strict: values.strict ?? false, page };
}

interface RawOptions {
  readonly positionals: string[];
  readonly values: {
    readonly out?: string | undefined;
    readonly force?: boolean | undefined;
    readonly map?: string | undefined;
    readonly json?: boolean | undefined;
    readonly strict?: boolean | undefined;
    readonly 'storage-state'?: string | undefined;
    readonly viewport?: string | undefined;
    readonly wait?: string | undefined;
    readonly timeout?: string | undefined;
    readonly help?: boolean | undefined;
  };
}

function parseOptions(args: string[]): RawOptions {
  return parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      out: { type: 'string' },
      force: { type: 'boolean' },
      map: { type: 'string' },
      json: { type: 'boolean' },
      strict: { type: 'boolean' },
      'storage-state': { type: 'string' },
      viewport: { type: 'string' },
      wait: { type: 'string' },
      timeout: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
}
