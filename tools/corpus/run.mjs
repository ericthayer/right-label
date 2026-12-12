// @ts-check
/**
 * Real-app corpus runner for auto mode. Not part of `pnpm test`.
 *
 *   node tools/corpus/run.mjs [--sites list.json] [--only id,id] [--record | --replay] [--headful]
 *
 * For each site in the site list (default sites.json): load once, measure, inject detect+runtime,
 * detect, apply a fixed test theme with the detected map, measure, remove,
 * measure. Writes out/<id>/result.json, before/after screenshots and
 * out/report.md. See README.md for what each metric means.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBundle } from './lib/bundle.mjs';
import { fetchLive, harFetcher } from './lib/bridge.mjs';
import { compare, foreignLogoSwaps } from './lib/compare.mjs';
import { sanitizeHar } from './lib/har.mjs';
import { installProbe } from './lib/probe.js';
import { writeReport } from './lib/report.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const sitesIdx = process.argv.indexOf('--sites');
/** Site list (default sites.json). Any other list writes under out/<list name>/ so it never mixes with the main corpus. */
const sitesPath = sitesIdx > 0 && process.argv[sitesIdx + 1] ? path.resolve(process.argv[sitesIdx + 1]) : path.join(here, 'sites.json');
const listName = path.basename(sitesPath, '.json');
const outDir = listName === 'sites' && path.dirname(sitesPath) === here ? path.join(here, 'out') : path.join(here, 'out', listName);
const { chromium } = createRequire(import.meta.url)('playwright');

const argv = process.argv.slice(2);
const flag = (/** @type {string} */ name) => argv.includes(name);
const onlyArg = argv[argv.indexOf('--only') + 1];
const only = argv.includes('--only') && onlyArg ? new Set(onlyArg.split(',')) : null;
const mode = flag('--replay') ? 'replay' : flag('--record') ? 'record' : 'live';
/** --rescore: recompute metrics from saved snapshots, no browser, no network. Combine with --replay for replay results. */
const rescore = flag('--rescore');
/**
 * Where the HARs live. Default: out/har/ (main list) or out/<list name>/har/.
 * --har-dir <dir> or RIGHT_LABEL_CORPUS_HARS=<dir> names a root holding one folder per list,
 * <dir>/<list name>/<id>.har (e.g. <dir>/sites/, <dir>/sites-holdout/), so recordings kept
 * outside the clone can be replayed. The flag wins over the variable.
 */
const harDirArg = argv.includes('--har-dir') ? argv[argv.indexOf('--har-dir') + 1] : undefined;
const harRoot = harDirArg || process.env.RIGHT_LABEL_CORPUS_HARS || '';
const harDir = harRoot ? path.join(path.resolve(harRoot), listName) : path.join(outDir, 'har');

/** @type {{ id: string, url: string, library: string, kind: string, notes: string, expect?: { notBrand?: { colours: string[], why: string } } }[]} */
const sites = JSON.parse(readFileSync(sitesPath, 'utf8')).filter((/** @type {any} */ s) => !only || only.has(s.id));
const THEME_COLORS = { primary: '#E8590C', secondary: '#1F3A5F', accent: '#0F766E' };
const SAMPLE = 1500;
/** Replays write next to, not over, the live results they are compared with. */
const resultsDir = mode === 'replay' ? path.join(outDir, 'replay') : outDir;

if (mode === 'record') mkdirSync(harDir, { recursive: true });
const bundle = rescore ? '' : buildBundle(repo, path.join(outDir, 'right-label.iife.js'));
const browser = rescore ? null : await chromium.launch({ headless: !flag('--headful') });

/** A small opaque PNG logo, drawn once in the browser. */
async function testLogo() {
  if (!browser) return '';
  const page = await browser.newPage();
  const src = await page.evaluate(() => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [160, 40];
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#0F766E';
    g.fillRect(0, 0, 160, 40);
    g.fillStyle = '#fff';
    g.font = 'bold 22px sans-serif';
    g.fillText('TENANT', 30, 28);
    return c.toDataURL('image/png');
  });
  await page.close();
  return src;
}
const theme = { version: 1, name: 'Corpus test', colors: THEME_COLORS, logos: { header: { src: await testLogo(), alt: 'Tenant' } } };
/** A substring of the tenant logo's URL: an element whose computed background-image contains it paints the tenant logo. */
const logoMarker = theme.logos.header.src.slice(30, 90);
const themeRgb = Object.fromEntries(Object.entries(THEME_COLORS).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]));

/** Waits until two consecutive snapshots agree (transitions done), max ~4 s. */
async function stableSnapshot(/** @type {import('playwright').Page} */ page) {
  let last = await page.evaluate(() => /** @type {any} */ (window).__corpus.snapshot());
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(400);
    const next = await page.evaluate(() => /** @type {any} */ (window).__corpus.snapshot());
    if (JSON.stringify(next) === JSON.stringify(last)) return next;
    last = next;
  }
  return last;
}

const toRgb = (/** @type {string} */ h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Metrics from the four snapshots, the detected map and the site's `expect` (sites.json). */
function score(/** @type {any} */ map, /** @type {any} */ snaps, /** @type {(typeof sites)[number]} */ site) {
  const roles = ['primary', 'secondary', 'accent'].map((r) => map.roles[r]).filter(Boolean);
  const sources = roles.map((b) => toRgb(b.source));
  const notBrand = (site.expect?.notBrand?.colours ?? []).map(toRgb);
  return { ...compare({ ...snaps, theme: themeRgb, mapped: mappedHexes(map), sources, notBrand }), foreignLogo: foreignLogoSwaps(snaps.logoPaint) };
}

/** Canonical hexes a role binding names: source, literals and plain-hex variable values. */
function mappedHexes(/** @type {any} */ map) {
  const set = new Set();
  for (const role of ['primary', 'secondary', 'accent']) {
    const b = map.roles[role];
    if (!b) continue;
    set.add(b.source.slice(0, 7));
    for (const lit of b.literals) set.add(lit.slice(0, 7));
  }
  return set;
}

/** @type {Map<string, Map<string, any[]>>} HAR path -> "METHOD origin+path" -> entries */
const harIndex = new Map();
/**
 * Replay fallback for a request whose exact URL is not in the HAR: when the HAR holds exactly
 * one response for the same method, origin and path (the URL differs only in its query, e.g. a
 * `cb=<Date.now()>` cache buster or a per-load `id=<uuid>`), serve that recorded response. Such
 * URLs can never match on replay, so re-recording would not help. Anything else is aborted, as
 * `notFound: 'abort'` did, and shows up in `failedRequests`.
 */
async function replayByPath(/** @type {import('playwright').Route} */ route, /** @type {string} */ har, /** @type {string[]} */ served) {
  let index = harIndex.get(har);
  if (!index) {
    index = new Map();
    for (const e of JSON.parse(readFileSync(har, 'utf8')).log.entries) {
      try {
        const u = new URL(e.request.url);
        const key = `${e.request.method} ${u.origin}${u.pathname}`;
        index.set(key, [...(index.get(key) ?? []), e]);
      } catch {}
    }
    harIndex.set(har, index);
  }
  const req = route.request();
  const u = new URL(req.url());
  const hits = (index.get(`${req.method()} ${u.origin}${u.pathname}`) ?? []).filter((e) => e.response.status > 0);
  if (hits.length !== 1 || !u.search) return route.abort();
  const { response } = hits[0];
  const body = response.content?.text ? Buffer.from(response.content.text, response.content.encoding === 'base64' ? 'base64' : 'utf8') : Buffer.alloc(0);
  const headers = Object.fromEntries(
    response.headers.filter((/** @type {any} */ h) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(h.name)).map((/** @type {any} */ h) => [h.name, h.value]),
  );
  served.push(`${req.resourceType()} ${req.url().slice(0, 160)}`);
  return route.fulfill({ status: response.status, headers, body });
}

async function runSite(/** @type {(typeof sites)[number]} */ site) {
  const dir = path.join(resultsDir, site.id);
  mkdirSync(dir, { recursive: true });
  const har = path.join(harDir, `${site.id}.har`);
  if (mode === 'replay' && !existsSync(har)) throw new Error(`no HAR recorded at ${har}`);
  if (!browser) throw new Error('no browser');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    bypassCSP: true,
    serviceWorkers: 'block',
    ...(mode === 'record' ? { recordHar: { path: har, content: 'embed', mode: 'full' } } : {}),
  });
  /** Replay only: requests the HAR holds under another query string (cache busters, per-load ids), served from that entry. */
  const nonceServed = /** @type {string[]} */ ([]);
  if (mode === 'replay') {
    // Routes run in reverse registration order: the HAR answers first and falls back here.
    await context.route('**/*', (route) => replayByPath(route, har, nonceServed));
    await context.routeFromHAR(har, { notFound: 'fallback' });
    // Pages that derive asset URLs from the date (cache busters) must ask for the recorded ones.
    const started = JSON.parse(readFileSync(har, 'utf8')).log.pages?.[0]?.startedDateTime;
    if (started) await context.clock.install({ time: new Date(started) });
  }
  const errors = { baseline: /** @type {string[]} */ ([]), tool: /** @type {string[]} */ ([]) };
  let phase = /** @type {'baseline' | 'tool'} */ ('baseline');
  const bridge = { calls: 0, failures: /** @type {string[]} */ ([]) };
  const fetchSheet = mode === 'replay' ? harFetcher(har) : fetchLive;
  try {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors[phase].push(`pageerror: ${e.message.slice(0, 300)}`));
    page.on('console', (m) => m.type() === 'error' && errors[phase].push(`console: ${m.text().slice(0, 300)}`));
    /** In replay these are requests missing from the HAR: the page may not be what was recorded. */
    const failedRequests = /** @type {string[]} */ ([]);
    page.on('requestfailed', (r) => failedRequests.push(`${r.resourceType()} ${r.failure()?.errorText ?? ''} ${r.url().slice(0, 160)}`));
    await page.exposeFunction('__rlFetchStylesheet', async (/** @type {string} */ href) => {
      bridge.calls++;
      try {
        return await fetchSheet(href);
      } catch (e) {
        bridge.failures.push(`${href}: ${/** @type {Error} */ (e).message}`);
        throw e;
      }
    });
    const t0 = Date.now();
    const response = await page.goto(site.url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(1500);
    const loadMs = Date.now() - t0;

    await page.evaluate(installProbe);
    const sample = await page.evaluate((max) => /** @type {any} */ (window).__corpus.select(max), SAMPLE);
    const pageLogos = await page.evaluate(() => /** @type {any} */ (window).__corpus.headerLogos());
    const A = await page.evaluate(() => /** @type {any} */ (window).__corpus.snapshot());
    await page.waitForTimeout(1200);
    const B = await page.evaluate(() => /** @type {any} */ (window).__corpus.snapshot());
    await page.screenshot({ path: path.join(dir, 'before.png') });

    phase = 'tool';
    await page.addScriptTag({ content: bundle });
    const detection = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      const t = performance.now();
      const report = await w.RightLabel.detectWithReport(document, { fetchStylesheet: (/** @type {string} */ h) => w.__rlFetchStylesheet(h) });
      w.__rlMap = report.tokenMap;
      return { report, ms: Math.round(performance.now() - t) };
    });
    const map = detection.report.tokenMap;
    const header = map.logoSlots.find((/** @type {any} */ s) => s.kind === 'header') ?? null;
    const logoBefore = header ? await page.evaluate((sel) => /** @type {any} */ (window).__corpus.logo(sel), header.selector) : null;
    // The page-logo rules the theme paints (it sets a header asset only): pin what they match now, before apply.
    const logoRules = map.logoSlots.filter((/** @type {any} */ s) => s.kind in theme.logos && s.technique !== 'link-icon').map((/** @type {any} */ s) => s.selector);
    const intendedCounts = await page.evaluate((sels) => /** @type {any} */ (window).__corpus.intend(sels), logoRules);

    const apply = await page.evaluate(async (spec) => {
      const w = /** @type {any} */ (window);
      const t = performance.now();
      w.__rlHandle = await w.RightLabel.applyTheme(spec, { tokenMap: w.__rlMap, fetchStylesheet: (/** @type {string} */ h) => w.__rlFetchStylesheet(h) });
      const ms = Math.round(performance.now() - t);
      const sheet = document.adoptedStyleSheets.at(-1);
      return { ms, warnings: w.__rlHandle.warnings.length, overrideRules: sheet?.cssRules.length ?? 0, overrideBytes: [...(sheet?.cssRules ?? [])].reduce((n, r) => n + r.cssText.length, 0) };
    }, theme);
    const C = await stableSnapshot(page);
    const logoAfter = header ? await page.evaluate((sel) => /** @type {any} */ (window).__corpus.logo(sel), header.selector) : null;
    const logoPaint = await page.evaluate((marker) => /** @type {any} */ (window).__corpus.logoPaint(marker), logoMarker);
    await page.screenshot({ path: path.join(dir, 'after.png') });

    await page.evaluate(() => /** @type {any} */ (window).__rlHandle.remove());
    const D = await stableSnapshot(page);
    // Second apply/remove cycle: a layout diff only counts when it reproduces, so host animations are not blamed.
    await page.evaluate(async (spec) => {
      const w = /** @type {any} */ (window);
      w.__rlHandle = await w.RightLabel.applyTheme(spec, { tokenMap: w.__rlMap, fetchStylesheet: (/** @type {string} */ h) => w.__rlFetchStylesheet(h) });
    }, theme);
    const C2 = await stableSnapshot(page);
    await page.evaluate(() => /** @type {any} */ (window).__rlHandle.remove());

    const snaps = { A, B, C, D, C2, logoIndex: logoBefore?.index ?? -1, logoPaint };
    writeFileSync(path.join(dir, 'snapshots.json.gz'), gzipSync(JSON.stringify(snaps)));
    const metrics = score(map, snaps, site);
    const baselineSet = new Set(errors.baseline);
    return {
      id: site.id, url: site.url, library: site.library, kind: site.kind, mode, ok: true,
      finalUrl: page.url(), httpStatus: response?.status() ?? null, loadMs,
      sample,
      detection: {
        ms: detection.ms,
        coverage: map.coverage ?? 0,
        stats: detection.report.stats,
        roles: Object.fromEntries(Object.entries(map.roles).map(([role, b]) => [role, {
          source: /** @type {any} */ (b).source, foreground: /** @type {any} */ (b).foreground ?? null,
          variables: /** @type {any} */ (b).variables.length, literals: /** @type {any} */ (b).literals.length,
          variableNames: /** @type {any} */ (b).variables.slice(0, 8).map((/** @type {any} */ v) => `${v.name}@${v.scope}`),
          literalValues: /** @type {any} */ (b).literals.slice(0, 12),
        }])),
        logoSlots: map.logoSlots,
      },
      apply,
      bridge,
      failedRequests,
      nonceServed,
      logo: {
        /** Logo-like elements in the page header found by the probe, independent of detect. */
        pageLogos,
        found: header !== null, slot: header, before: logoBefore, after: logoAfter,
        swapped: !!logoBefore && !!logoAfter && (logoBefore.content !== logoAfter.content || logoBefore.backgroundImage !== logoAfter.backgroundImage),
        sizeKept: !!logoBefore && !!logoAfter && logoBefore.rect[2] === logoAfter.rect[2] && logoBefore.rect[3] === logoAfter.rect[3],
        /** The slot selector no longer matches its own element once the theme is applied. */
        selectorLost: !!logoAfter && !logoAfter.matchesNow,
        /** Per painted logo rule, the elements its selector matched before apply. */
        rules: logoRules.map((/** @type {string} */ selector, /** @type {number} */ i) => ({ selector, matched: intendedCounts[i] })),
      },
      metrics,
      errors: { baseline: errors.baseline.length, tool: errors.tool, introduced: errors.tool.filter((e) => !baselineSet.has(e)) },
      tokenMap: map,
    };
  } finally {
    await context.close();
    if (mode === 'record' && existsSync(har)) sanitizeHar(har);
  }
}

const results = [];
for (const site of sites) {
  const started = Date.now();
  process.stdout.write(`${site.id.padEnd(26)} `);
  /** @type {any} */
  let result;
  try {
    if (rescore) {
      const dir = path.join(resultsDir, site.id);
      result = JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'));
      if (result.ok) {
        result.metrics = score(result.tokenMap, JSON.parse(gunzipSync(readFileSync(path.join(dir, 'snapshots.json.gz'))).toString()), site);
        // Results recorded before the probe pinned the logo element: the box comes from the snapshots.
        if (result.logo.found && !result.logo.after && result.metrics.logoBox) {
          Object.assign(result.logo, { sizeKept: !result.metrics.logoBox.sizeChanged, selectorLost: true, swapped: false });
        }
      }
    } else result = await runSite(site);
  } catch (error) {
    result = { id: site.id, url: site.url, library: site.library, kind: site.kind, mode, ok: false, error: String(/** @type {Error} */ (error).message ?? error).split('\n')[0] };
  }
  mkdirSync(path.join(resultsDir, site.id), { recursive: true });
  writeFileSync(path.join(resultsDir, site.id, 'result.json'), JSON.stringify(result, null, 2));
  results.push(result);
  console.log(result.ok ? `ok   ${((Date.now() - started) / 1000).toFixed(1)}s  coverage ${result.detection.coverage.toFixed(2)}  brand ${result.metrics.brand.changed}/${result.metrics.brand.total}` : `FAIL ${result.error}`);
}
await browser?.close();

const harBytes = sites.reduce((n, s) => {
  try {
    return n + statSync(path.join(harDir, `${s.id}.har`)).size;
  } catch {
    return n;
  }
}, 0);
const report = writeReport(results, { mode: rescore ? `${results[0]?.mode ?? mode} (rescored)` : mode, harBytes, date: new Date().toISOString() });
writeFileSync(path.join(resultsDir, 'report.md'), report);
console.log(`\nreport: ${path.relative(repo, path.join(resultsDir, 'report.md'))}  HAR total ${(harBytes / 1e6).toFixed(1)} MB`);
