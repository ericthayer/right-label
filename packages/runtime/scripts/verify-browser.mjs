/**
 * Real-browser verification of @right-label/runtime. Not part of `pnpm test`.
 *
 *   node packages/runtime/scripts/verify-browser.mjs          (from the repo root)
 *
 * Needs Playwright with Chromium resolvable by `require('playwright')` (it is
 * not a dependency of this repo) and the workspace's esbuild. The script
 * bundles the runtime from source, serves `packages/runtime/fixtures/` on a
 * random local port (the same server under 127.0.0.1 plays a second origin),
 * applies themes with a pinned token map and checks the result through
 * `getComputedStyle`. Exits 1 when an assertion fails. It also prints the
 * minified + gzipped bundle sizes. The cascade-order and logo-slot suites live
 * in verify-browser-suites.mjs, as is the strict-CSP suite (no 'unsafe-inline',
 * securitypolicyviolation listener, header-only nonce).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { CSP_NONCE, CSP_POLICIES, cascadeSuite, cspSuite, cssInJsSuite, logoSuite, lookalikeSuite, noLandmarkSuite } from './verify-browser-suites.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const fixtures = resolve(here, '../fixtures');
const out = mkdtempSync(join(tmpdir(), 'right-label-verify-'));
const { chromium } = createRequire(import.meta.url)('playwright');

/** Bundles the runtime from source; packages not listed in `inline` stay external. */
function esbuild(outfile, inline, ...args) {
  bundle(inline, `--outfile=${outfile}`, ...args);
  return readFileSync(outfile);
}
function bundle(inline, ...args) {
  const packages = ['core', 'detect'].map((name) =>
    inline.includes(name) ? `--alias:@right-label/${name}=./packages/${name}/src/index.ts` : `--external:@right-label/${name}`,
  );
  execFileSync('pnpm', ['exec', 'esbuild', 'packages/runtime/src/index.ts', '--bundle', '--log-level=warning', ...packages, ...args], { cwd: repo, stdio: 'inherit' });
}
const gz = (buffer) => `${gzipSync(buffer, { level: 9 }).length} B gzip (${buffer.length} B min)`;

// ---- bundles -------------------------------------------------------------
esbuild(join(out, 'runtime.js'), ['core', 'detect'], '--format=iife', '--global-name=RightLabel');
/**
 * ESM with code splitting, as a consumer's bundler emits it: modules the
 * runtime imports on demand (`<style>` fallback, `fetchStylesheet` re-reads,
 * detect) become their own chunks. Returns the entry chunk plus every chunk it
 * imports statically (what loads before the first themed paint) and, apart,
 * each chunk loaded only on demand.
 */
function esbuildSplit(outdir, inline) {
  const metafile = join(outdir, 'meta.json');
  bundle(inline, '--format=esm', '--minify', '--splitting', `--outdir=${outdir}`, `--metafile=${metafile}`);
  const outputs = JSON.parse(readFileSync(metafile, 'utf8')).outputs;
  const gzipOf = (path) => gzipSync(readFileSync(join(repo, path)), { level: 9 }).length;
  const entry = Object.keys(outputs).find((path) => outputs[path].entryPoint === 'packages/runtime/src/index.ts');
  const core = new Set([entry]);
  for (const path of core) for (const { path: next, kind, external } of outputs[path].imports) if (!external && kind === 'import-statement') core.add(next);
  const lazy = Object.keys(outputs).filter((path) => !core.has(path) && path.endsWith('.js'));
  const sum = (paths) => paths.reduce((total, path) => total + gzipOf(path), 0);
  return { core: sum([...core]), lazy: lazy.map((path) => `${basename(path)} ${gzipOf(path)} B`), all: sum([...core, ...lazy]) };
}
const RUNTIME_BUDGET = 5376; // 5.25 KB: raised from 5120 for the logo guard (#2) plus the SSR handover (#3)
// Budgeted: the first-paint core. On-demand chunks are listed beside it, and the sum of all chunks too.
const split = esbuildSplit(join(out, 'split'), []);
const runtimeOnly = split.core;
const sizes = {
  'runtime only, first-paint core (core + detect external)': `${runtimeOnly} B gzip, budget ${RUNTIME_BUDGET} B`,
  'runtime only, on-demand chunks': split.lazy.join(', '),
  'runtime only, all chunks': `${split.all} B gzip`,
  'runtime only, one file (core + detect external)': gz(esbuild(join(out, 'a.js'), [], '--format=esm', '--minify')),
  'runtime + core (pinned mode, detect external)': gz(esbuild(join(out, 'b.js'), ['core'], '--format=esm', '--minify')),
  'runtime + core + detect (auto mode)': gz(esbuild(join(out, 'c.js'), ['core', 'detect'], '--format=esm', '--minify')),
};
// Served at /esm/ to check that the on-demand chunks load, under CSP, where a bundler splits them out.
esbuildSplit(join(out, 'esm'), ['core']);

// ---- themes --------------------------------------------------------------
const WIDE_LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="40" viewBox="0 0 400 40"><rect width="400" height="40" fill="#e11d48"/></svg>')}`;
const TOKEN_MAPS = {
  hardcoded: {
    version: 1,
    pinned: true,
    roles: { primary: { source: '#2563eb', variables: [], literals: ['#1d4ed8'] } },
    logoSlots: [
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 124, height: 36 },
      { kind: 'header', selector: 'svg.mark', technique: 'inline-svg', width: 40, height: 40 },
      { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32 },
    ],
  },
  variables: {
    version: 1,
    pinned: true,
    roles: {
      primary: {
        source: '#2563eb',
        variables: [
          { name: '--primary', scope: ':root', value: '#2563eb' },
          { name: '--primary-hover', scope: ':root', value: '#1d4ed8' },
          { name: '--brand-hsl', scope: ':root', value: '221 83% 53%' },
        ],
        literals: [],
      },
    },
    logoSlots: [{ kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32 }],
  },
};
const ROSE = { version: 1, name: 'Rose', colors: { primary: '#e11d48' }, logos: { header: { src: WIDE_LOGO, alt: 'Tenant' }, favicon: { src: 'tenant-logo.svg' } } };
const GREEN = { version: 1, name: 'Green', colors: { primary: '#16a34a' }, logos: { header: { src: 'tenant-logo.svg' } } };
const HOSTILE = {
  version: 1,
  name: 'Hostile',
  colors: { primary: 'red;} body{display:none} x{color:red' },
  logos: {
    header: { src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=1"><script>window.__pwned=1</script></svg>");} body{display:none!important} x{y:url("', alt: '"><img src=x onerror="window.__pwned=1">' },
    favicon: { src: 'javascript:window.__pwned=1' },
  },
};

// ---- server --------------------------------------------------------------
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
const json = { '/theme-rose.json': ROSE, '/theme-green.json': GREEN, '/map-variables.json': TOKEN_MAPS.variables };
const server = createServer((request, response) => {
  const path = normalize(new URL(request.url, 'http://x').pathname);
  try {
    let body;
    if (json[path]) body = JSON.stringify(json[path]);
    else if (path === '/runtime.js') body = readFileSync(join(out, 'runtime.js'));
    else if (path.startsWith('/esm/') && path.endsWith('.js')) body = readFileSync(join(out, 'esm', basename(path)));
    else if (CSP_POLICIES[path]) body = readFileSync(join(fixtures, 'csp.html'));
    else body = readFileSync(join(fixtures, path));
    if (path.endsWith('.html')) body = String(body).replaceAll('__PORT__', String(server.address().port));
    const csp = CSP_POLICIES[path] ? { 'content-security-policy': CSP_POLICIES[path] } : {};
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store', ...csp });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));
const origin = `http://localhost:${server.address().port}`;

// ---- assertions ----------------------------------------------------------
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
}
function same(name, a, b) {
  let at = 0;
  if (typeof a === 'string' && typeof b === 'string') while (at < a.length && a[at] === b[at]) at++;
  const from = Math.max(0, at - 80);
  check(name, a === b, `expected ${JSON.stringify(b)?.slice(from, from + 300)}\n      received ${JSON.stringify(a)?.slice(from, from + 300)}`);
}

/** Everything theming must not change: fonts and boxes of every element. */
const layoutOf = (page) =>
  page.evaluate(() =>
    JSON.stringify(
      Array.from(document.querySelectorAll('body, body *'), (el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return [el.tagName, el.className?.baseVal ?? el.className, style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, box.x, box.y, box.width, box.height];
      }),
    ),
  );
/** Every colour-ish computed value of every element, for exact restore checks. */
const paintOf = (page) =>
  page.evaluate(() => {
    const props = ['color', 'background-color', 'background-image', 'background-size', 'border-top-color', 'border-bottom-color', 'outline-color', 'text-decoration-color', 'box-shadow', 'fill', 'content', 'object-fit', 'width', 'height', 'display', 'opacity'];
    const root = getComputedStyle(document.documentElement);
    return JSON.stringify([
      ['--primary', '--primary-hover', '--brand-hsl', '--danger'].map((name) => root.getPropertyValue(name)),
      Array.from(document.querySelectorAll('html, body, body *'), (el) => props.map((prop) => getComputedStyle(el).getPropertyValue(prop))),
      Array.from(document.querySelectorAll('link, img'), (el) => [el.getAttribute('href'), el.getAttribute('alt'), el.getAttribute('src')]),
      document.adoptedStyleSheets.length,
      document.querySelectorAll('style').length,
    ]);
  });
const css = (page, selector, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s)).getPropertyValue(p), [selector, prop]);
const rect = (page, selector) => page.evaluate((s) => JSON.stringify(document.querySelector(s).getBoundingClientRect()), selector);
const shot = async (page, selector) => (await page.locator(selector).screenshot()).toString('base64');

const ROSE_RGB = 'rgb(225, 29, 72)';
const BLUE_RGB = 'rgb(37, 99, 235)';
const browser = await chromium.launch();

async function open(path) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  await page.goto(`${origin}${path}`, { waitUntil: 'load' });
  return { page, problems };
}

try {
  // ======== hard-coded page ========
  {
    console.log('\n# hardcoded.html (pinned token map, strict CSP)');
    const { page, problems } = await open('/hardcoded.html');
    await page.exposeFunction('nodeFetchCss', async (href) => (await fetch(href)).text());
    const layout0 = await layoutOf(page);
    const paint0 = await paintOf(page);
    const html0 = await page.content();
    const logoBox0 = await rect(page, 'img.logo');
    const markBox0 = await rect(page, 'svg.mark');
    const logoShot0 = await shot(page, 'img.logo');
    const markShot0 = await shot(page, 'svg.mark');
    same('fixture sanity: primary button is brand blue before theming', await css(page, '#primary', 'background-color'), BLUE_RGB);

    await page.evaluate(async ([spec, tokenMap]) => {
      window.theme = await RightLabel.applyTheme(spec, { tokenMap, fetchStylesheet: (href) => window.nodeFetchCss(href) });
    }, [ROSE, TOKEN_MAPS.hardcoded]);

    same('CSP: no violation, no page error on apply', problems.join('; '), '');
    same('tier 1+2 live in one adopted stylesheet, no <style> injected', await page.evaluate(() => `${document.adoptedStyleSheets.length}/${document.querySelectorAll('style').length}`), '1/0');
    same('hard-coded background changed (shorthand `background`)', await css(page, '#primary', 'background-color'), ROSE_RGB);
    const hover = await css(page, '#primary', 'border-top-color');
    check('ramp literal (#1d4ed8 border) changed', hover !== 'rgb(29, 78, 216)', hover);
    same('box-shadow: brand colour changed, alpha kept, neutral shadow kept', await css(page, '#primary', 'box-shadow'), 'rgba(225, 29, 72, 0.4) 0px 2px 6px 0px, rgba(0, 0, 0, 0.1) 0px 0px 0px 1px inset');
    const hero = await css(page, '.hero', 'background-image');
    check('gradient: brand stops changed, red stop and url() kept', hero.startsWith(`linear-gradient(90deg, ${ROSE_RGB} 0%, `) && hero.includes('rgb(220, 38, 38) 100%)') && hero.includes(`url("${origin}/logo.svg")`), hero);
    same('@media (min-width) rule changed', await css(page, '.banner', 'background-color'), ROSE_RGB);
    same('header border (shorthand `border-bottom`) changed', await css(page, 'header', 'border-bottom-color'), ROSE_RGB);
    same('!important declaration changed', await css(page, '.link', 'color'), ROSE_RGB);
    same('named @layer rule changed', await css(page, '.layered-only', 'color'), ROSE_RGB);
    same('layer order kept: unlayered grey still beats layered brand', await css(page, '.layered.plain', 'color'), 'rgb(107, 114, 128)');
    same('non-brand: error red text unchanged', await css(page, '.error', 'color'), 'rgb(220, 38, 38)');
    same('non-brand: muted grey text unchanged', await css(page, '.muted', 'color'), 'rgb(107, 114, 128)');
    same('non-brand: body text unchanged', await css(page, 'body', 'color'), 'rgb(17, 24, 39)');
    same('cascade order kept: .btn.btn-danger still red', await css(page, '#danger', 'background-color'), 'rgb(220, 38, 38)');
    same('cascade order kept: .btn.btn-danger border still dark red', await css(page, '#danger', 'border-top-color'), 'rgb(185, 28, 28)');
    same('cross-origin sheet rewritten via fetchStylesheet', await css(page, '.cross', 'background-color'), ROSE_RGB);
    same('font-family and every element box byte-identical after apply', await layoutOf(page), layout0);
    same('logo <img> rendered box unchanged (new asset is 400x40)', await rect(page, 'img.logo'), logoBox0);
    same('inline-svg logo rendered box unchanged', await rect(page, 'svg.mark'), markBox0);
    check('logo <img> pixels changed', (await shot(page, 'img.logo')) !== logoShot0);
    check('inline-svg logo pixels changed', (await shot(page, 'svg.mark')) !== markShot0);
    same('img alt set from asset', await page.getAttribute('img.logo', 'alt'), 'Tenant');
    same('img src attribute untouched', await page.getAttribute('img.logo', 'src'), 'logo.svg');
    same('favicon href replaced', await page.getAttribute('link[rel="icon"]', 'href'), `${origin}/tenant-logo.svg`);

    // observation
    await page.evaluate(() => document.querySelector('link[rel="icon"]').setAttribute('href', 'favicon.svg?host-rerender'));
    await page.waitForTimeout(50);
    same('favicon re-asserted after the host rewrites it', await page.getAttribute('link[rel="icon"]', 'href'), `${origin}/tenant-logo.svg`);
    await page.evaluate(() => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'css/late.css';
      link.id = 'late';
      document.head.append(link);
    });
    await page.waitForFunction((rose) => getComputedStyle(document.querySelector('.late')).outlineColor === rose, ROSE_RGB, { timeout: 3000 }).catch(() => {});
    same('stylesheet added later is themed (observer)', await css(page, '.late', 'outline-color'), ROSE_RGB);
    await page.evaluate(() => {
      document.getElementById('late').remove();
      document.querySelector('link[rel="icon"]').setAttribute('href', 'favicon.svg');
    });
    await page.waitForTimeout(400);
    same('favicon still ours after the host reset it', await page.getAttribute('link[rel="icon"]', 'href'), `${origin}/tenant-logo.svg`);

    // update
    await page.evaluate((spec) => window.theme.update(spec), GREEN);
    same('update(): hard-coded colour follows the new spec', await css(page, '#primary', 'background-color'), 'rgb(22, 163, 74)');
    same('update(): media rule follows', await css(page, '.banner', 'background-color'), 'rgb(22, 163, 74)');
    same('update(): still exactly one adopted sheet', await page.evaluate(() => document.adoptedStyleSheets.length), 1);
    same('update(): favicon restored when the new spec has none', await page.getAttribute('link[rel="icon"]', 'href'), 'favicon.svg');
    same('update(): alt restored when the new asset has none', await page.getAttribute('img.logo', 'alt'), 'Acme');
    same('update(): logo box still unchanged', await rect(page, 'img.logo'), logoBox0);
    same('update(): fonts and boxes still byte-identical', await layoutOf(page), layout0);
    same('update(): error red still unchanged', await css(page, '.error', 'color'), 'rgb(220, 38, 38)');

    // hostile theme
    await page.evaluate((spec) => window.theme.update(spec), HOSTILE);
    await page.waitForTimeout(100);
    same('hostile theme: no script ran', await page.evaluate(() => window.__pwned ?? null), null);
    same('hostile theme: body still displayed', await css(page, 'body', 'display'), 'block');
    same('hostile theme: javascript: favicon rejected', await page.getAttribute('link[rel="icon"]', 'href'), 'favicon.svg');
    same('hostile theme: alt is inert text', await page.evaluate(() => document.querySelectorAll('img').length), 1);
    same('hostile theme: fonts and boxes byte-identical', await layoutOf(page), layout0);
    same('hostile theme: invalid colour ignored, brand blue back', await css(page, '#primary', 'background-color'), BLUE_RGB);

    // remove
    await page.evaluate((spec) => window.theme.update(spec), ROSE);
    await page.evaluate(() => {
      window.theme.remove();
      window.theme.remove();
    });
    same('remove(): every computed colour/logo value restored exactly', await paintOf(page), paint0);
    same('remove(): fonts and boxes restored exactly', await layoutOf(page), layout0);
    same('remove(): DOM serialisation identical to before', await page.content(), html0);
    same('remove(): logo pixels restored', await shot(page, 'img.logo'), logoShot0);
    same('remove(): inline-svg pixels restored', await shot(page, 'svg.mark'), markShot0);
    await page.evaluate(() => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'css/late.css';
      document.head.append(link);
    });
    await page.waitForTimeout(500);
    same('remove(): observers disconnected (late sheet not themed)', await css(page, '.late', 'outline-color'), BLUE_RGB);
    same('no CSP violation or page error during the whole run', problems.join('; '), '');
    await page.close();
  }

  // ======== variable page ========
  {
    console.log('\n# variables.html (pinned token map, strict CSP)');
    const { page, problems } = await open('/variables.html');
    const layout0 = await layoutOf(page);
    const paint0 = await paintOf(page);
    await page.evaluate(async ([spec, tokenMap]) => {
      window.theme = await RightLabel.applyTheme(spec, { tokenMap });
    }, [ROSE, TOKEN_MAPS.variables]);
    same('variable --primary re-declared', (await css(page, 'html', '--primary')).trim(), '#e11d48');
    same('var(--primary) consumer changed', await css(page, '#primary', 'background-color'), ROSE_RGB);
    check('ramp variable --primary-hover changed', (await css(page, '#primary', 'border-top-color')) !== 'rgb(29, 78, 216)');
    const chip = await css(page, '.chip', 'background-color');
    check('channel-triplet variable (hsl(var(--brand-hsl))) changed and still parses', chip !== 'rgb(37, 99, 235)' && chip !== 'rgba(0, 0, 0, 0)' && /^rgb\(22\d, (2\d|3\d), 7\d\)$/.test(chip), chip);
    same('non-brand variable --danger unchanged', await css(page, '.error', 'color'), 'rgb(220, 38, 38)');
    same('non-brand variable --muted unchanged', await css(page, '.muted', 'color'), 'rgb(107, 114, 128)');
    same('fonts and boxes byte-identical after apply', await layoutOf(page), layout0);
    await page.evaluate((spec) => window.theme.update(spec), GREEN);
    same('update(): variable consumer follows', await css(page, '#primary', 'background-color'), 'rgb(22, 163, 74)');
    await page.evaluate(() => window.theme.remove());
    same('remove(): everything restored exactly', await paintOf(page), paint0);

    // <right-label-theme>
    const events = await page.evaluate(async () => {
      RightLabel.defineThemeElement();
      const element = document.createElement('right-label-theme');
      const seen = [];
      let waiting = null;
      for (const type of ['theme-applied', 'theme-error']) {
        element.addEventListener(type, (event) => {
          seen.push(`${type}:${Array.isArray(event.detail)}`);
          waiting?.();
        });
      }
      const next = () => new Promise((done) => (waiting = done));
      element.setAttribute('token-map', '/map-variables.json');
      element.setAttribute('src', '/theme-green.json');
      const first = next();
      document.body.append(element);
      element.setAttribute('src', '/theme-rose.json');
      await first;
      await new Promise((done) => setTimeout(done, 300));
      seen.push(getComputedStyle(document.querySelector('#primary')).backgroundColor, `${element.getBoundingClientRect().height}`);
      const failed = next();
      element.setAttribute('src', '/missing.json');
      await failed;
      element.remove();
      seen.push(getComputedStyle(document.querySelector('#primary')).backgroundColor, String(document.adoptedStyleSheets.length));
      return seen.join(' | ');
    });
    same('<right-label-theme>: last src wins, renders nothing, theme-error on 404, removed on disconnect', events, `theme-applied:true | ${ROSE_RGB} | 0 | theme-error:false | ${BLUE_RGB} | 0`);
    same('layout identical after element removed', await layoutOf(page), layout0);
    same('no CSP violation or page error (a 404 console error is expected)', problems.filter((p) => !p.includes('404')).join('; '), '');
    await page.close();
  }

  // ======== cascade order and logo slots ========
  await cascadeSuite({ open, same, check, css, paintOf });
  await logoSuite({ open, same, check, paintOf, layoutOf });
  await lookalikeSuite({ open, same, check });
  await noLandmarkSuite({ open, same, check, layoutOf });
  await cssInJsSuite({ open, same, check, css, paintOf, layoutOf });
  await cspSuite({ browser, origin, same, check, paintOf, themes: { rose: ROSE, green: GREEN, tokenMap: TOKEN_MAPS.variables } });

  // ======== on-demand chunks (split ESM, as a consumer's bundler emits it) ========
  {
    console.log('\n# on-demand chunks (split ESM build, strict CSP)');
    /** Chunk names the page requests from /esm/ besides the entry, hash dropped. */
    const chunksOf = (page) => {
      const loaded = [];
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/esm/') && path !== '/esm/index.js') loaded.push(path.slice(5).replace(/-\w+\.js$/, ''));
      });
      return loaded;
    };
    const apply = (page, spec, options) =>
      page.evaluate(async ([spec, options]) => {
        const runtime = await import('/esm/index.js');
        const nodeFetch = options.fetchStylesheet ? { fetchStylesheet: (href) => window.nodeFetchCss(href) } : {};
        window.theme = await runtime.applyTheme(spec, { ...options, ...nodeFetch });
      }, [spec, options]);

    const { page, problems } = await open('/hardcoded.html');
    const loaded = chunksOf(page);
    await page.exposeFunction('nodeFetchCss', async (href) => (await fetch(href)).text());
    await apply(page, ROSE, { tokenMap: TOKEN_MAPS.hardcoded });
    same('pinned apply loads no on-demand chunk', loaded.join(), '');
    same('pinned apply from the split build: themed', await css(page, '#primary', 'background-color'), ROSE_RGB);
    same('without a fetcher the cross-origin sheet stays unread', await css(page, '.cross', 'background-color') === ROSE_RGB, false);
    await page.evaluate(() => window.theme.remove());
    await apply(page, ROSE, { tokenMap: TOKEN_MAPS.hardcoded, fetchStylesheet: true });
    same('fetchStylesheet loads only the refetch chunk', loaded.join(), 'refetch');
    same('cross-origin sheet rewritten via the on-demand refetch chunk', await css(page, '.cross', 'background-color'), ROSE_RGB);
    await page.evaluate(() => window.theme.remove());
    same('split build: no CSP violation or page error', problems.join('; '), '');
    await page.close();

    const nonced = await open('/csp-nonce.html');
    const fallbackLoaded = chunksOf(nonced.page);
    await nonced.page.evaluate(() => {
      window.__violations = [];
      document.addEventListener('securitypolicyviolation', (event) => window.__violations.push(event.effectiveDirective));
      window.CSSStyleSheet = function () {
        throw new TypeError('Illegal constructor');
      };
    });
    await apply(nonced.page, ROSE, { tokenMap: TOKEN_MAPS.variables, nonce: CSP_NONCE });
    same('no constructable stylesheets: loads only the style-element chunk', fallbackLoaded.join(), 'style-element');
    same('<style> fallback from the on-demand chunk: themed', await css(nonced.page, '#primary', 'background-color'), ROSE_RGB);
    same('<style> fallback from the on-demand chunk: one nonce\'d <style>', await nonced.page.evaluate(() => document.querySelectorAll('style[data-right-label]').length), 1);
    await nonced.page.evaluate(() => window.theme.remove());
    same('<style> fallback chunk: remove() takes the <style> away', await nonced.page.evaluate(() => document.querySelectorAll('style').length), 0);
    same('<style> fallback chunk: zero CSP violations, no page error', [...(await nonced.page.evaluate(() => window.__violations)), ...nonced.problems].join('; '), '');
    await nonced.page.close();
  }

  // ======== auto mode ========
  console.log('\n# auto mode (no tokenMap; uses @right-label/detect from source)');
  const detectSource = readFileSync(join(repo, 'packages/detect/src/index.ts'), 'utf8');
  if (detectSource.includes('not implemented: detectTokenMap')) {
    console.log('SKIP  detectTokenMap is not implemented yet');
  } else {
    for (const path of ['/variables.html', '/hardcoded.html']) {
      const { page, problems } = await open(path);
      const layout0 = await layoutOf(page);
      const paint0 = await paintOf(page);
      const outcome = await page.evaluate(async (spec) => {
        try {
          window.theme = await RightLabel.applyTheme(spec);
          return { tokenMap: window.theme.tokenMap, warnings: window.theme.warnings };
        } catch (error) {
          return { error: String(error?.stack ?? error) };
        }
      }, ROSE);
      if (outcome.error) {
        check(`auto ${path}: applyTheme resolved`, false, outcome.error);
      } else {
        console.log(`INFO  auto ${path}: detected ${JSON.stringify(outcome.tokenMap).slice(0, 900)}`);
        same(`auto ${path}: primary button themed`, await css(page, '#primary', 'background-color'), ROSE_RGB);
        same(`auto ${path}: error red unchanged`, await css(page, '.error', 'color'), 'rgb(220, 38, 38)');
        same(`auto ${path}: muted grey unchanged`, await css(page, '.muted', 'color'), 'rgb(107, 114, 128)');
        same(`auto ${path}: fonts and boxes byte-identical`, await layoutOf(page), layout0);
        await page.evaluate(() => window.theme.remove());
        same(`auto ${path}: remove() restores everything`, await paintOf(page), paint0);
      }
      same(`auto ${path}: no CSP violation or page error`, problems.join('; '), '');
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
  rmSync(out, { recursive: true, force: true });
}

console.log('\n# bundle sizes (esbuild --minify, gzip -9)');
for (const [name, size] of Object.entries(sizes)) console.log(`${name}: ${size}`);
check(`runtime-only bundle within its ${RUNTIME_BUDGET} B gzip budget`, runtimeOnly <= RUNTIME_BUDGET, `${runtimeOnly} B`);
const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} assertions passed`);
process.exit(failed.length > 0 ? 1 : 0);
