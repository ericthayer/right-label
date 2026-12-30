/**
 * Drives Chromium through Playwright, an optional peer dependency loaded at
 * run time. Only the handful of Playwright members used here are typed, so
 * the package needs no Playwright types to build.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { PageOptions } from './args.js';
import { withDeadline } from './deadline.js';
import { CliError } from './errors.js';
import { createStylesheetFetcher, type StylesheetFetcher } from './stylesheet-fetch.js';
import {
  PAGE_GLOBAL,
  type CheckedPage,
  type PageApi,
  type ProbeRequest,
  type ScanReport,
  type ScannedPage,
  type StylesheetTexts,
  type WithMissing,
} from './types.js';

interface PwResponse {
  status(): number;
}
interface PwPage {
  goto(url: string, options: { waitUntil: 'load'; timeout: number }): Promise<PwResponse | null>;
  url(): string;
  waitForLoadState(state: 'networkidle', options: { timeout: number }): Promise<void>;
  waitForSelector(selector: string, options: { state: 'visible'; timeout: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  addScriptTag(options: { content: string }): Promise<unknown>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
}
interface PwContext {
  newPage(): Promise<PwPage>;
  close(): Promise<void>;
}
interface PwBrowser {
  newContext(options: Record<string, unknown>): Promise<PwContext>;
  close(): Promise<void>;
}
interface PwChromium {
  launch(options: { headless: boolean }): Promise<PwBrowser>;
}

const INSTALL_HINT =
  'Playwright is required: npm i -D playwright && npx playwright install chromium (it is an optional peer dependency of @right-label/cli)';
const NETWORK_IDLE_MS = 10_000;
const SETTLE_MS = 500;
/** How long closing a page or the browser may take; a page stuck in a loop can block it. */
const CLOSE_MS = 5_000;
/** Rounds of fetching sheets the page asked for: its own sheets, then nested `@import`s. */
const MAX_FETCH_ROUNDS = 6;
/** Stylesheets fetched per page, all rounds together. */
const MAX_FETCHED_SHEETS = 300;

function isChromium(value: unknown): value is PwChromium {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'launch') === 'function';
}

async function loadChromium(): Promise<PwChromium> {
  const specifier = 'playwright';
  let loaded: unknown;
  try {
    // require() honors NODE_PATH, so a globally installed Playwright is found too.
    loaded = createRequire(import.meta.url)(specifier);
  } catch {
    try {
      loaded = await import(specifier);
    } catch {
      throw new CliError(INSTALL_HINT);
    }
  }
  const chromium: unknown = typeof loaded === 'object' && loaded !== null ? Reflect.get(loaded, 'chromium') : undefined;
  if (!isChromium(chromium)) throw new CliError(INSTALL_HINT);
  return chromium;
}

async function loadPageBundle(): Promise<string> {
  try {
    return await readFile(new URL('./page.js', import.meta.url), 'utf8');
  } catch {
    throw new CliError('dist/page.js is missing; build the package (pnpm --filter @right-label/cli build)');
  }
}

/** Checks a storage-state file's shape without ever echoing its contents. */
async function verifyStorageState(path: string): Promise<void> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new CliError(`cannot read storage state ${path} as JSON`);
  }
  const ok =
    typeof value === 'object' && value !== null && Array.isArray(Reflect.get(value, 'cookies')) && Array.isArray(Reflect.get(value, 'origins'));
  if (!ok) throw new CliError(`${path} is not a Playwright storage state (expected "cookies" and "origins")`);
}

/**
 * Runs a page-side read until it stops asking for stylesheets it could not
 * read, fetching each one from Node under the rules in stylesheet-fetch.ts.
 */
async function withStylesheets<T>(
  fetchSheet: StylesheetFetcher,
  read: (texts: StylesheetTexts) => Promise<WithMissing<T>>,
): Promise<T> {
  const texts: Record<string, string | null> = {};
  let outcome = await read(texts);
  for (let round = 0; round < MAX_FETCH_ROUNDS && outcome.missing.length > 0; round++) {
    const room = MAX_FETCHED_SHEETS - Object.keys(texts).length;
    const wanted = outcome.missing.filter((href) => !Object.hasOwn(texts, href)).slice(0, Math.max(0, room));
    if (wanted.length === 0) break;
    const fetched = await Promise.all(wanted.map(fetchSheet));
    wanted.forEach((href, i) => {
      texts[href] = fetched[i] ?? null;
    });
    outcome = await read(texts);
  }
  return outcome.result;
}

export interface Session {
  scan(url: string): Promise<ScannedPage>;
  check(url: string, request: ProbeRequest): Promise<CheckedPage>;
  close(): Promise<void>;
}

/** Launches Chromium once; every URL then gets a fresh context. */
export async function openSession(options: PageOptions, log: (line: string) => void): Promise<Session> {
  const [chromium, bundle] = await Promise.all([loadChromium(), loadPageBundle()]);
  if (options.storageState !== undefined) await verifyStorageState(options.storageState);
  const browser = await chromium.launch({ headless: true });

  async function withPage<T>(url: string, read: (page: PwPage, fetchSheet: StylesheetFetcher) => Promise<T>): Promise<T> {
    const context = await browser.newContext({
      viewport: options.viewport,
      deviceScaleFactor: 1,
      // Reading only: the injected bundle must run on strict-CSP pages too.
      bypassCSP: true,
      serviceWorkers: 'block',
      ...(options.storageState !== undefined ? { storageState: options.storageState } : {}),
    });
    try {
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'load', timeout: options.timeoutMs }).catch((error: unknown) => {
        throw new CliError(`cannot load ${url}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
      });
      if (response && response.status() >= 400) throw new CliError(`${url} responded ${response.status()}`);
      if (new URL(page.url()).pathname !== new URL(url).pathname) {
        log(`note: ${url} redirected to ${page.url()}${options.storageState ? ' (is the storage state still valid?)' : ''}`);
      }
      await page.waitForLoadState('networkidle', { timeout: Math.min(NETWORK_IDLE_MS, options.timeoutMs) }).catch(() => undefined);
      if (options.wait !== undefined) {
        await page.waitForSelector(options.wait, { state: 'visible', timeout: options.timeoutMs }).catch(() => {
          throw new CliError(`${url}: "${options.wait}" did not become visible within ${options.timeoutMs} ms`);
        });
      }
      // Fonts that never settle are not worth failing for; a page that never answers fails just below.
      await withDeadline(page.evaluate(() => document.fonts.ready.then(() => true), null), Math.min(NETWORK_IDLE_MS, options.timeoutMs), () => new Error('fonts')).catch(() => undefined);
      await page.waitForTimeout(SETTLE_MS);
      // Private addresses are allowed only on the host the user named.
      const fetchOnce = createStylesheetFetcher([url]);
      const cache = new Map<string, Promise<string | null>>();
      const fetchSheet: StylesheetFetcher = (href) => {
        const known = cache.get(href) ?? fetchOnce(href);
        cache.set(href, known);
        return known;
      };
      // One limit for everything read from the page: nothing below has a timeout of its own.
      const limit = options.timeoutMs * 2;
      return await withDeadline(
        page.addScriptTag({ content: bundle }).then(() => read(page, fetchSheet)),
        limit,
        () => new CliError(`${url}: the page did not answer within ${limit} ms (twice --timeout)`),
      );
    } finally {
      await withDeadline(context.close(), CLOSE_MS, () => new Error('close')).catch(() => undefined);
    }
  }

  const scanPage = (page: PwPage, texts: StylesheetTexts): Promise<WithMissing<ScanReport>> =>
    page.evaluate(([global, given]) => (Reflect.get(globalThis, global) as PageApi).scan(given), [PAGE_GLOBAL, texts] as const);

  return {
    scan: (url) =>
      withPage(url, async (page, fetchSheet) => {
        log(`scanning ${url}`);
        const report = await withStylesheets(fetchSheet, (texts) => scanPage(page, texts));
        return { url, report };
      }),
    check: (url, request) =>
      withPage(url, async (page, fetchSheet) => {
        log(`checking ${url}`);
        const report = await withStylesheets(fetchSheet, (texts) => scanPage(page, texts));
        const probe = await withStylesheets(fetchSheet, (texts) =>
          page.evaluate(
            ([global, ask, given]) => (Reflect.get(globalThis, global) as PageApi).probe(ask, given),
            [PAGE_GLOBAL, request, texts] as const,
          ),
        );
        return { url, report, probe };
      }),
    close: () => withDeadline(browser.close(), CLOSE_MS, () => new Error('close')).catch(() => undefined),
  };
}
