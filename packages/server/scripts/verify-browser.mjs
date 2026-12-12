/**
 * Real-browser proof that a server-rendered theme paints from the first frame.
 * Not part of `pnpm test`.
 *
 *   node packages/server/scripts/verify-browser.mjs          (from the repo root)
 *
 * Needs Playwright with Chromium resolvable by `require('playwright')` and the
 * workspace's esbuild. Serves fixtures/first-paint.html with a render-blocking
 * stylesheet delayed by 1 s and the tenant theme JSON delayed by 1.5 s (so the
 * runtime applies well after first paint), under a nonce CSP. Variants:
 *
 *   plain     no theme at all (layout reference)
 *   control   runtime only: the flash this package exists to remove
 *   ssr       renderThemeHead() in <head> + runtime
 *   ssr-only  renderThemeHead() without the runtime
 *   bad-nonce renderThemeHead() with a nonce the CSP does not allow
 *
 * Every paint is captured twice, independently: CDP screencast frames (pixels
 * sampled in a second page through <canvas>) and a requestAnimationFrame
 * recorder installed before any page script, which reads computed colours at
 * the start of every rendered frame. Exits 1 when an assertion fails.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const fixtures = resolve(here, '../fixtures');
const require = createRequire(join(repo, 'package.json'));
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const NONCE = 'c3NyLW5vbmNlLTEyMw==';
const HOST = [37, 99, 235]; // #2563eb
const TENANT = [225, 29, 72]; // #e11d48
const HOST_LOGO = [15, 23, 42]; // #0f172a
const TENANT_LOGO = [22, 163, 74]; // #16a34a
const LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32"><rect width="120" height="32" fill="#16a34a"/></svg>')}`;
const SPEC = { version: 1, name: 'Rose', colors: { primary: '#e11d48' }, logos: { header: { src: LOGO, alt: 'Tenant' } } };
const MAP = {
  version: 1,
  pinned: true,
  roles: {
    primary: {
      source: '#2563eb',
      variables: [
        { name: '--primary', scope: ':root', value: '#2563eb' },
        { name: '--brand-hsl', scope: ':root', value: '221 83% 53%' },
      ],
      literals: [],
    },
  },
  logoSlots: [{ kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32 }],
};

// ---- bundles ---------------------------------------------------------------
const alias = Object.fromEntries(['core', 'detect', 'runtime'].map((name) => [`@right-label/${name}`, join(repo, `packages/${name}/src/index.ts`)]));
alias['@right-label/runtime/logo'] = join(repo, 'packages/runtime/src/logo.ts');
const bundle = (entry, options) => esbuild.build({ entryPoints: [entry], bundle: true, write: false, alias, logLevel: 'warning', ...options }).then((r) => r.outputFiles[0].text);
const runtimeJs = await bundle(join(repo, 'packages/runtime/src/index.ts'), { format: 'iife', globalName: 'RightLabel' });
// platform "neutral" fails on any Node built-in: the renderer is edge-safe by construction.
const serverJs = await bundle(join(repo, 'packages/server/src/index.ts'), { format: 'iife', globalName: 'RightLabelServer', platform: 'neutral' });
const edge = vm.createContext({ URL });
vm.runInContext(serverJs, edge);
const head = (nonce, map = MAP) => vm.runInContext(`RightLabelServer.renderThemeHead(${JSON.stringify(SPEC)}, ${JSON.stringify(map)}, ${JSON.stringify({ nonce })})`, edge);
/** No header landmark (M1-9): the header slots name the div bar they sit in as their region. */
const BAR_MAP = {
  ...MAP,
  logoSlots: [
    { kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32, matches: 1, region: 'div.topbar' },
    { kind: 'header', selector: 'a.name', technique: 'text', width: 120, height: 20, matches: 1, region: 'div.topbar' },
  ],
};

// ---- server ----------------------------------------------------------------
const VARIANTS = {
  plain: { head: '', runtime: false },
  control: { head: '', runtime: true },
  ssr: { head: head(NONCE), runtime: true },
  'ssr-only': { head: head(NONCE), runtime: false },
  'bad-nonce': { head: head('bm90LXRoZS1ub25jZQ=='), runtime: false },
};
const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
/** Requests per path for the page being captured. */
let hits = {};
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://x');
  const path = url.pathname;
  hits[path] = (hits[path] ?? 0) + 1;
  const variant = VARIANTS[url.searchParams.get('v') ?? ''];
  if (path === '/page' && variant) {
    const html = readFileSync(join(fixtures, 'first-paint.html'), 'utf8')
      .replace('<!--RIGHT-LABEL-HEAD-->', variant.head)
      .replace('<!--RIGHT-LABEL-ELEMENT-->', variant.runtime ? '<right-label-theme src="/theme.json" token-map="/map.json"></right-label-theme>' : '');
    response.writeHead(200, {
      'content-type': 'text/html',
      'cache-control': 'no-store',
      'content-security-policy': `default-src 'self'; style-src 'self' 'nonce-${NONCE}'; img-src 'self' data:; script-src 'self'`,
    });
    return response.end(html);
  }
  if (path === '/bar' && variant) {
    const html = readFileSync(join(fixtures, 'no-landmark.html'), 'utf8')
      .replace('<!--RIGHT-LABEL-HEAD-->', variant.head ? head(NONCE, BAR_MAP) : '')
      .replace('<!--RIGHT-LABEL-ELEMENT-->', variant.runtime ? '<right-label-theme src="/theme.json" token-map="/map-bar.json"></right-label-theme>' : '');
    response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store', 'content-security-policy': `default-src 'self'; style-src 'self' 'nonce-${NONCE}'; img-src 'self' data:; script-src 'self'` });
    return response.end(html);
  }
  if (path === '/slow.css') await delay(1000);
  if (path === '/theme.json') await delay(1500);
  const body = path === '/theme.json' ? JSON.stringify(SPEC) : path === '/map.json' ? JSON.stringify(MAP) : path === '/map-bar.json' ? JSON.stringify(BAR_MAP) : path === '/runtime.js' ? runtimeJs : null;
  try {
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' });
    response.end(body ?? readFileSync(join(fixtures, path.slice(1))));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

// ---- capture ---------------------------------------------------------------
/** Installed before any page script; reads what each rendered frame will paint. */
function recorder() {
  const violations = [];
  globalThis.__violations = violations;
  document.addEventListener('securitypolicyviolation', (event) => violations.push(`${event.effectiveDirective} ${event.blockedURI || '(inline)'}`));
  const frames = [];
  globalThis.__frames = frames;
  const start = performance.now();
  const tick = () => {
    const pick = (selector, property) => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element).getPropertyValue(property) : null;
    };
    const button = document.querySelector('#tier1');
    frames.push({
      t: performance.now(),
      styled: button ? getComputedStyle(button).width === '160px' : false,
      tier1: pick('#tier1', 'background-color'),
      chip: pick('#chip', 'background-color'),
      border: pick('header', 'border-bottom-color'),
      logo: pick('img.logo', 'background-image'),
      sponsor: pick('#sponsor', 'background-image'),
      tier2: pick('#tier2', 'color'),
      ssr: document.querySelector('style[data-right-label-ssr]') !== null,
      adopted: document.adoptedStyleSheets.length,
      boxes: button ? ['header', '#tier1', '#chip', '#tier2', 'img.logo', '.body'].map((s) => JSON.stringify(document.querySelector(s)?.getBoundingClientRect())) : null,
    });
    if (performance.now() - start < 4500) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const layoutOf = (page) =>
  page.evaluate(() =>
    JSON.stringify(
      Array.from(document.querySelectorAll('body, body *:not(right-label-theme)'), (el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return [el.tagName, style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, box.x, box.y, box.width, box.height];
      }),
    ),
  );

const browser = await chromium.launch();
const decoder = await browser.newPage();

/** Pixel RGB at CSS points in each screencast frame, decoded by the browser itself. */
async function sample(frames, points) {
  return decoder.evaluate(
    async ([images, at]) => {
      const out = [];
      for (const data of images) {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context.drawImage(bitmap, 0, 0);
        const scale = bitmap.width / 800;
        out.push(Object.fromEntries(Object.entries(at).map(([name, [x, y]]) => [name, Array.from(context.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data.slice(0, 3))])));
      }
      return out;
    },
    [frames.map((frame) => frame.data), points],
  );
}

async function capture(variant) {
  const page = await browser.newPage({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 1 });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push({ data });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const errors = [];
  hits = {};
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.addInitScript(recorder);
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  // Headless screencast only emits on damage; poll screenshots as well for a dense timeline.
  let polling = true;
  const poller = (async () => {
    // A capture can stall across the navigation commit; never wait on one for long.
    while (polling) frames.push(await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png' }).catch(() => ({ data: null })), delay(250).then(() => ({ data: null }))]));
  })();
  await page.goto(`${origin}/page?v=${variant}`, { waitUntil: 'load' });
  await page.waitForTimeout(VARIANTS[variant].runtime ? 3500 : 1500);
  polling = false;
  await poller;
  await cdp.send('Page.stopScreencast');
  for (let i = frames.length - 1; i >= 0; i--) if (!frames[i].data) frames.splice(i, 1);
  const recorded = await page.evaluate(() => globalThis.__frames);
  const points = await page.evaluate(() => {
    const center = (s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    // Inside the padding, clear of the label: a centre pixel can land on a glyph whose
    // anti-aliasing depends on the system fonts installed (it did on GitHub runners).
    const fill = (s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [r.x + 3, r.y + r.height / 2];
    };
    const header = document.querySelector('header').getBoundingClientRect();
    return { tier1: fill('#tier1'), chip: fill('#chip'), border: [header.width / 2, header.bottom - 4], logo: center('img.logo') };
  });
  const violations = await page.evaluate(() => globalThis.__violations);
  const result = { recorded, pixels: await sample(frames, points), layout: await layoutOf(page), errors, violations, hits: { ...hits } };
  return result;
}

// ---- assertions ------------------------------------------------------------
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${String(detail).slice(0, 500)}`}`);
}
const near = (rgb, target, tolerance = 40) => rgb.every((value, i) => Math.abs(value - target[i]) <= tolerance);
const rgbOf = (css) => (css?.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
const PROBES = ['tier1', 'chip', 'border'];

const runs = {};
for (const variant of Object.keys(VARIANTS)) runs[variant] = await capture(variant);

check('renderThemeHead runs in a bare vm context (URL only): no DOM or Node globals', VARIANTS.ssr.head.startsWith('<style data-right-label-ssr nonce='));
for (const [variant, run] of Object.entries(runs)) {
  const styled = run.recorded.filter((f) => f.styled);
  check(`${variant}: ${run.pixels.length} painted frames sampled, ${styled.length} styled rAF frames recorded`, run.pixels.length >= 20 && styled.length >= 10);
}

const { control, ssr, plain } = runs;
const hostFrames = (run, probe) => run.pixels.filter((frame) => near(frame[probe], HOST)).length;
check('control (runtime only) does flash: the host colour is painted before the runtime applies', PROBES.every((p) => hostFrames(control, p) > 0) && near(rgbOf(control.recorded.find((f) => f.styled).tier1), HOST), JSON.stringify(control.pixels[0]));
check('control eventually paints the tenant colour', near(control.pixels.at(-1).tier1, TENANT), JSON.stringify(control.pixels.at(-1)));

for (const probe of PROBES) {
  check(`ssr: no screencast frame ever paints the host colour (${probe})`, hostFrames(ssr, probe) === 0, JSON.stringify(ssr.pixels.map((f) => f[probe])));
  const rafHost = ssr.recorded.filter((f) => f.styled && near(rgbOf(f[probe]), HOST, 2));
  check(`ssr: no rendered rAF frame computes the host colour (${probe})`, rafHost.length === 0, JSON.stringify(rafHost[0]));
}
const firstPainted = ssr.pixels.find((frame) => !near(frame.tier1, [255, 255, 255], 8));
check('ssr: the first painted frame already shows the tenant colour', firstPainted !== undefined && near(firstPainted.tier1, TENANT) && near(firstPainted.chip, TENANT) && near(firstPainted.border, TENANT), JSON.stringify(firstPainted));
const firstStyled = ssr.recorded.find((f) => f.styled);
check('ssr: the first styled rAF frame computes tenant colours with the server style in place', firstStyled?.ssr === true && firstStyled.adopted === 0 && PROBES.every((p) => near(rgbOf(firstStyled[p]), TENANT, 2)), JSON.stringify(firstStyled));
check('ssr: the logo is the tenant logo from the first frame, never the host logo', ssr.pixels.every((f) => !near(f.logo, HOST_LOGO, 12)) && near(firstPainted?.logo ?? [], TENANT_LOGO), JSON.stringify(ssr.pixels.map((f) => f.logo)));
check('ssr: tier 2 (hard-coded literal) is not in first paint, as documented', near(rgbOf(firstStyled?.tier2), HOST, 2), firstStyled?.tier2);

for (const variant of ['ssr', 'ssr-only', 'control']) {
  const painted = runs[variant].recorded.filter((f) => f.sponsor !== null && f.sponsor !== 'none');
  check(`${variant}: the look-alike outside the header never gets the tenant logo, in any frame`, painted.length === 0, JSON.stringify(painted[0]));
}

const last = ssr.recorded.at(-1);
check('ssr: once the runtime applies, its adopted sheet replaces the server style', last.ssr === false && last.adopted === 1, JSON.stringify(last));
check('ssr: tier 2 is layered on once the runtime has the CSSOM', !near(rgbOf(last.tier2), HOST, 2) && near(rgbOf(last.tier2), TENANT, 2), last.tier2);
const handover = ssr.recorded.filter((f) => f.styled && !f.ssr && f.adopted === 0);
check('ssr: no frame between the server style leaving and the runtime sheet arriving', handover.length === 0, JSON.stringify(handover[0]));
check('ssr: tier 1 stays tenant through the handover despite a more specific host --primary rule (last frame)', PROBES.every((p) => near(rgbOf(last[p]), TENANT, 2)), JSON.stringify(last));

const flash = (run) => {
  const first = run.recorded.find((f) => f.styled);
  const themed = run.recorded.find((f) => f.styled && near(rgbOf(f.tier1), TENANT, 2));
  return first && themed ? Math.round(themed.t - first.t) : null;
};
console.log(`info  host brand visible after first paint: control ${flash(control)} ms, ssr ${flash(ssr)} ms`);
const firstBoxes = (run) => run.recorded.find((f) => f.styled)?.boxes;
check('layout: first styled frame of ssr has the same boxes as the unthemed page', JSON.stringify(firstBoxes(ssr)) === JSON.stringify(firstBoxes(plain)), `${firstBoxes(ssr)}\n      ${firstBoxes(plain)}`);
for (const variant of ['ssr', 'ssr-only', 'control']) {
  check(`layout: ${variant} after load is identical to the unthemed page (fonts and every box)`, runs[variant].layout === plain.layout);
}
const ssrOnly = runs['ssr-only'].recorded.at(-1);
check('ssr-only: server style alone themes tier 1 and stays in place without the runtime', ssrOnly.ssr && near(rgbOf(ssrOnly.tier1), TENANT, 2), JSON.stringify(ssrOnly));
const bad = runs['bad-nonce'].recorded.find((f) => f.styled);
check('bad-nonce: CSP blocks the style, so the nonce is what lets it through', near(rgbOf(bad?.tier1), HOST, 2) && runs['bad-nonce'].errors.some((e) => /Content Security Policy/i.test(e)), JSON.stringify([bad, runs['bad-nonce'].errors]));
check('<right-label-theme> upgrade fetches the theme and map once each (not once per attribute)', ssr.hits['/theme.json'] === 1 && ssr.hits['/map.json'] === 1, JSON.stringify(ssr.hits));
check('ssr: no console errors (CSP accepted the nonce)', ssr.errors.length === 0, ssr.errors.join('\n'));
for (const variant of ['plain', 'control', 'ssr', 'ssr-only']) {
  check(`${variant}: zero securitypolicyviolation events (no 'unsafe-inline' in the policy)`, runs[variant].violations.length === 0, runs[variant].violations.join('; '));
}
check('bad-nonce: the violation is reported as style-src-elem', runs['bad-nonce'].violations.some((v) => v.startsWith('style-src-elem')), runs['bad-nonce'].violations.join('; '));

// ---- no header landmark: the slots' region (runtime and server parity) ------
/** What each element of the bar page paints once loaded (and, without the runtime, what the server style alone paints). */
async function barState(variant) {
  const page = await browser.newPage({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`${origin}/bar?v=${variant}`, { waitUntil: 'load' });
  await page.waitForTimeout(VARIANTS[variant].runtime ? 3000 : 1200);
  const state = await page.evaluate(() =>
    Object.fromEntries(['own', 'name', 'sponsor', 'sponsor-name'].map((id) => {
      const style = getComputedStyle(document.getElementById(id));
      return [id, `${style.backgroundImage.startsWith('url(') ? 'tenant' : 'none'}|${style.webkitTextFillColor === 'rgba(0, 0, 0, 0)' ? 'hidden' : 'shown'}`];
    })),
  );
  const layout = await layoutOf(page);
  await page.close();
  return { state, layout, errors };
}
const bar = { plain: await barState('plain'), 'ssr-only': await barState('ssr-only'), ssr: await barState('ssr') };
const BAR_WANT = JSON.stringify({ own: 'tenant|shown', name: 'tenant|hidden', sponsor: 'none|shown', 'sponsor-name': 'none|shown' });
check('no landmark, ssr-only: the server style alone swaps the logo and the wordmark in the bar, never the look-alikes outside it', JSON.stringify(bar['ssr-only'].state) === BAR_WANT, JSON.stringify(bar['ssr-only'].state));
check('no landmark, ssr + runtime: the runtime paints the same elements as the server', JSON.stringify(bar.ssr.state) === BAR_WANT, JSON.stringify(bar.ssr.state));
check('no landmark: the unthemed page paints neither', JSON.stringify(bar.plain.state) === JSON.stringify({ own: 'none|shown', name: 'none|shown', sponsor: 'none|shown', 'sponsor-name': 'none|shown' }), JSON.stringify(bar.plain.state));
check('no landmark: fonts and every box identical to the unthemed page', bar['ssr-only'].layout === bar.plain.layout && bar.ssr.layout === bar.plain.layout);
check('no landmark: no console errors', [...bar['ssr-only'].errors, ...bar.ssr.errors].length === 0, [...bar['ssr-only'].errors, ...bar.ssr.errors].join('\n'));

await browser.close();
server.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} assertions passed`);
process.exit(failed > 0 ? 1 : 0);
