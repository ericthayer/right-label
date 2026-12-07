/**
 * Drives Chromium through Playwright, an optional peer dependency loaded at
 * run time. Only the handful of Playwright members used here are typed, so
 * the package needs no Playwright types to build.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { PageOptions } from './args.js';
import { CliError } from './errors.js';
import { FETCH_BRIDGE, PAGE_GLOBAL, type CheckedPage, type PageApi, type ProbeRequest, type ScannedPage } from './types.js';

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
  exposeFunction(name: string, fn: (href: string) => Promise<string>): Promise<void>;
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
const STYLESHEET_TIMEOUT_MS = 15_000;
const MAX_STYLESHEET_BYTES = 5 * 1024 * 1024;

function isChromium(value: unknown): value is PwChromium {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'launch') === 'function';
}

async function loadChromium(): Promise<PwChromium> {
  const specifier = 'playwright';
  let loaded: unknown;
  try {
    // require() honours NODE_PATH, so a globally installed Playwright is found too.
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
 * Fetches a stylesheet the page cannot read (cross-origin without CORS), like
 * the extension's service worker: http(s) only, no cookies, CSS only, capped.
 */
export async function fetchStylesheet(href: string): Promise<string> {
  const url = new URL(href);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported protocol');
  const response = await fetch(url, { signal: AbortSignal.timeout(STYLESHEET_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  if (!/text\/css/i.test(type) && !/\.css$/i.test(url.pathname)) throw new Error('not a stylesheet');
  const text = await response.text();
  if (text.length > MAX_STYLESHEET_BYTES) throw new Error('stylesheet too large');
  return text;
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

  async function withPage<T>(url: string, read: (page: PwPage) => Promise<T>): Promise<T> {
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
      await page.exposeFunction(FETCH_BRIDGE, fetchStylesheet);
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
      await page.evaluate(() => document.fonts.ready.then(() => true), null);
      await page.waitForTimeout(SETTLE_MS);
      await page.addScriptTag({ content: bundle });
      return await read(page);
    } finally {
      await context.close();
    }
  }

  return {
    scan: (url) =>
      withPage(url, async (page) => {
        log(`scanning ${url}`);
        const report = await page.evaluate((global) => (Reflect.get(globalThis, global) as PageApi).scan(true), PAGE_GLOBAL);
        return { url, report };
      }),
    check: (url, request) =>
      withPage(url, async (page) => {
        log(`checking ${url}`);
        const report = await page.evaluate((global) => (Reflect.get(globalThis, global) as PageApi).scan(true), PAGE_GLOBAL);
        const probe = await page.evaluate(
          ([global, ask]) => (Reflect.get(globalThis, global) as PageApi).probe(ask, true),
          [PAGE_GLOBAL, request] as const,
        );
        return { url, report, probe };
      }),
    close: () => browser.close(),
  };
}
