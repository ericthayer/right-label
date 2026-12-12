// Real-browser check of @right-label/detect against the pages in ../fixtures.
//
// Run from the repo root:
//
//   node packages/detect/scripts/verify-browser.mjs            # assert
//   node packages/detect/scripts/verify-browser.mjs --print    # also dump each TokenMap
//
// Needs Playwright with Chromium available to `require('playwright')`. It is
// deliberately NOT part of `pnpm test`: CI has no browser. The script bundles
// src/index.ts with esbuild (core is aliased to its source, so no prior build
// is needed), serves the fixtures from two local origins (the second one has
// no CORS headers, to exercise the `fetchStylesheet` fallback), runs detection
// in the page and compares the result with what each fixture is known to hold.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const fixtures = path.resolve(here, '../fixtures');
const require = createRequire(path.join(repo, 'package.json'));
const esbuild = require('esbuild');
const { chromium } = require('playwright');
const print = process.argv.includes('--print');

const TYPES = { '.html': 'text/html', '.css': 'text/css' };

function serve(transform) {
  return new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      try {
        const name = path.basename(new URL(request.url, 'http://x').pathname);
        const body = await readFile(path.join(fixtures, name), 'utf8');
        response.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'text/plain' });
        response.end(transform ? transform(body) : body);
      } catch {
        response.writeHead(404).end();
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

const bundle = await esbuild.build({
  entryPoints: [path.resolve(here, '../src/index.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'RightLabelDetect',
  alias: { '@right-label/core': path.join(repo, 'packages/core/src/index.ts') },
});
const script = bundle.outputFiles[0].text;

const remote = await serve();
const local = await serve((body) => body.replaceAll('__REMOTE__', remote.origin));
const browser = await chromium.launch();
const failures = [];

async function detect(file, { withFetcher = false, before } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  if (withFetcher) {
    await page.exposeFunction('__fetchStylesheet', async (href) => (await fetch(href)).text());
  }
  await page.goto(`${local.origin}/${file}`, { waitUntil: 'load' });
  if (before) await page.evaluate(before);
  const htmlBefore = await page.evaluate(() => document.documentElement.outerHTML);
  await page.addScriptTag({ content: script });
  const report = await page.evaluate(
    (useFetcher) =>
      globalThis.RightLabelDetect.detectWithReport(
        document,
        useFetcher ? { fetchStylesheet: (href) => globalThis.__fetchStylesheet(href) } : {},
      ),
    withFetcher,
  );
  // Every slot selector must match exactly one element, and detection must not touch the DOM.
  const counts = await page.evaluate(
    (selectors) => selectors.map((selector) => document.querySelectorAll(selector).length),
    report.tokenMap.logoSlots.map((slot) => slot.selector),
  );
  const htmlAfter = await page.evaluate(() => {
    document.querySelectorAll('script:not([src])').forEach((s) => s.textContent?.includes('RightLabelDetect') && s.remove());
    return document.documentElement.outerHTML;
  });
  await page.close();
  assert.deepEqual(errors, [], 'no page errors');
  assert.ok(counts.every((count) => count === 1), `each logo selector matches one element: ${counts}`);
  assert.equal(htmlAfter, htmlBefore, 'DOM untouched');
  return report;
}

function summarize(tokenMap) {
  const roles = Object.entries(tokenMap.roles).map(([role, b]) => {
    const vars = b.variables.map((v) => `${v.name}@${v.scope}`).join(', ');
    const fgVars = (b.foregroundVariables ?? []).map((v) => `${v.name}@${v.scope}`).join(', ');
    return `    ${role}: ${b.source} fg=${b.foreground ?? '-'}\n      vars: ${vars || '-'}\n      fgVars: ${fgVars || '-'}\n      literals: ${b.literals.join(' ') || '-'}`;
  });
  const logos = tokenMap.logoSlots.map((s) => `    ${s.kind} ${s.technique} ${s.width}x${s.height} ${s.selector}`);
  return `  coverage ${tokenMap.coverage}\n${roles.join('\n')}\n${logos.join('\n')}`;
}

async function check(name, options, expectations) {
  try {
    const report = await detect(name, options);
    if (print) console.log(JSON.stringify(report, null, 2));
    console.log(`${options.label ?? name}\n${summarize(report.tokenMap)}\n  stats ${JSON.stringify(report.stats)}`);
    expectations(report.tokenMap, report.stats);
    console.log('  PASS\n');
  } catch (error) {
    failures.push(name);
    console.log(`  FAIL ${error.message}\n`);
  }
}

const names = (bindings) => (bindings ?? []).map((v) => `${v.name}@${v.scope}`);
const has = (list, item, message) => assert.ok(list.includes(item), `${message}: expected ${item} in [${list.join(', ')}]`);
const lacks = (list, item, message) => assert.ok(!list.includes(item), `${message}: unexpected ${item}`);

await check('shadcn.html', {}, (map) => {
  const { primary, secondary, accent, surface, text } = map.roles;
  assert.equal(map.version, 1);
  assert.equal(map.pinned, false);
  assert.equal(primary?.source, '#7c3aed');
  has(names(primary.variables), '--primary@:root', 'primary variable');
  has(names(primary.variables), '--primary@.dark', 'dark scope kept');
  has(names(primary.variables), '--ring@:root', 'same-colour variable joins primary');
  lacks(names(primary.variables), '--destructive@:root', 'status colour stays out');
  assert.equal(primary.variables.find((v) => v.name === '--primary' && v.scope === ':root').value, '262.1 83.3% 57.8%');
  assert.equal(primary.foreground, '#f9fafb');
  has(names(primary.foregroundVariables), '--primary-foreground@:root', 'primary foreground variable');
  // A grey secondary is reported but binds nothing document-wide: re-declaring it would recolour every muted surface.
  assert.equal(secondary?.source, '#f3f4f6');
  lacks(names(secondary.variables), '--secondary@:root', 'grey secondary stays unbound');
  assert.equal(accent?.source, '#23a997');
  assert.equal(accent.foreground, '#ffffff');
  assert.equal(surface?.source, '#ffffff');
  has(names(surface.variables), '--background@:root', 'surface variable');
  has(names(surface.variables), '--background@.dark', 'surface dark scope');
  assert.equal(text?.source, '#020817');
  has(names(text.variables), '--foreground@:root', 'text variable');
  assert.ok(map.coverage > 0.8, `coverage ${map.coverage}`);
  const [logo] = map.logoSlots;
  assert.deepEqual(
    { kind: logo.kind, technique: logo.technique, width: logo.width, height: logo.height },
    { kind: 'header', technique: 'img', width: 96, height: 32 },
  );
  assert.ok(!/sc-|css-/.test(logo.selector), `stable selector, got ${logo.selector}`);
  assert.equal(map.logoSlots.filter((s) => s.kind !== 'favicon').length, 1, 'avatar is not a logo');
  assert.equal(map.logoSlots.filter((s) => s.kind === 'favicon').length, 3);
});

await check(
  'shadcn.html',
  { label: 'shadcn.html (html.dark)', before: () => document.documentElement.classList.add('dark') },
  (map) => {
    assert.equal(map.roles.primary?.source, '#6d28d9');
    assert.equal(map.roles.surface?.source, '#030712');
    assert.equal(map.roles.text?.source, '#f9fafb');
  },
);

await check('bootstrap.html', {}, (map) => {
  const { primary, secondary, surface, text, accent } = map.roles;
  assert.equal(primary?.source, '#0d6efd');
  for (const name of ['--bs-primary@:root', '--bs-primary-rgb@:root', '--bs-blue@:root', '--bs-link-color@:root', '--bs-btn-bg@.btn-primary', '--bs-btn-hover-bg@.btn-primary']) {
    has(names(primary.variables), name, 'primary variable');
  }
  for (const hex of ['#0d6efd', '#0a58ca', '#86b7fe', '#0d6efd80']) has(primary.literals, hex, 'primary ramp');
  for (const hex of ['#842029', '#f8d7da', '#0f5132', '#6c757d', '#ffffff']) lacks(primary.literals, hex, 'not in primary ramp');
  lacks(names(primary.variables), '--bs-danger@:root', 'danger stays out');
  lacks(names(primary.variables), '--bs-btn-bg@.btn-danger', 'danger button stays out');
  assert.equal(primary.foreground, '#ffffff');
  has(names(primary.foregroundVariables), '--bs-btn-color@.btn-primary', 'button label variable');
  lacks(names(primary.foregroundVariables), '--bs-btn-color@.btn-danger', 'other buttons stay out');
  // Component-scoped literals: outline and disabled buttons carry the brand in their own scope.
  for (const name of ['--bs-btn-color@.btn-outline-primary', '--bs-btn-hover-bg@.btn-outline-primary', '--bs-btn-disabled-bg@.btn-primary', '--bs-btn-disabled-color@.btn-outline-primary']) {
    has(names(primary.variables), name, 'component-scoped primary variable');
  }
  assert.ok(
    primary.variables.some((v) => v.name === '--bs-btn-border-color' && v.scope.split(',').map((s) => s.trim()).includes('.btn-outline-primary')),
    'outline border variable',
  );
  for (const variable of [...primary.variables, ...(primary.foregroundVariables ?? [])]) {
    assert.ok(!/danger/.test(variable.scope), `danger scope stays out: ${variable.name}@${variable.scope}`);
  }
  // A grey secondary binds only the components named for it, never the document-wide grey.
  assert.equal(secondary?.source, '#6c757d');
  has(names(secondary.variables), '--bs-btn-bg@.btn-secondary', 'secondary button variable');
  lacks(names(secondary.variables), '--bs-secondary@:root', 'document-wide grey stays unbound');
  assert.equal(accent, undefined, 'no accent guessed from status colours');
  assert.equal(surface?.source, '#ffffff');
  has(names(surface.variables), '--bs-body-bg@:root', 'surface variable');
  lacks(names(surface.variables), '--bs-btn-color@.btn-primary', 'button label is not surface');
  assert.equal(text?.source, '#212529');
  has(names(text.variables), '--bs-body-color@:root', 'text variable');
  const [logo] = map.logoSlots;
  assert.equal(logo.technique, 'img');
  assert.equal(logo.kind, 'header');
  assert.deepEqual([logo.width, logo.height], [120, 30]);
  assert.equal(logo.selector, 'a[href="/"] > img', 'hashed class avoided, anchored on the home link');
  assert.equal(map.logoSlots.at(-1).kind, 'favicon');
});

await check('legacy.html', {}, (map) => {
  const { primary, secondary, surface, text } = map.roles;
  assert.equal(primary?.source, '#e67e22');
  assert.deepEqual(primary.variables, []);
  for (const hex of ['#e67e22', '#d35400']) has(primary.literals, hex, 'primary ramp');
  // #f39c12 is 15 degrees of hue away from the brand orange: outside the 12 degree ramp.
  for (const hex of ['#f39c12', '#c0392b', '#e74c3c', '#2c3e50', '#16a085', '#dddddd', '#333333']) lacks(primary.literals, hex, 'not in primary ramp');
  assert.equal(primary.foreground, '#ffffff');
  // The teal paints a hero band and a tag but no control: decoration alone does not make an unnamed role.
  assert.equal(secondary, undefined, 'no secondary without controls');
  assert.equal(surface?.source, '#fdfdfd');
  assert.equal(text?.source, '#333333');
  const page = map.logoSlots.filter((s) => s.kind !== 'favicon');
  assert.equal(page[0].technique, 'inline-svg');
  assert.equal(page[0].kind, 'header');
  assert.deepEqual([page[0].width, page[0].height], [160, 36]);
  assert.ok(!/sc-|kXyzQw/.test(page[0].selector), `generated classes avoided, got ${page[0].selector}`);
  const background = page.find((s) => s.technique === 'background-image');
  assert.ok(background, 'CSS background logo found');
  assert.deepEqual([background.kind, background.width, background.height], ['other', 140, 40]);
});

await check('cross-origin.html', { label: 'cross-origin.html (no fetcher)' }, (map, stats) => {
  assert.equal(stats.unreadableStylesheets, 1);
  assert.equal(map.coverage, 0, 'an unreadable sheet leaves its colours uncovered');
  assert.equal(map.roles.primary?.variables.length ?? 0, 0, 'nothing bound from an unreadable sheet');
  assert.equal(map.logoSlots[0].selector, '#site-logo');
});

await check('cross-origin.html', { label: 'cross-origin.html (fetchStylesheet)', withFetcher: true }, (map, stats) => {
  assert.equal(stats.unreadableStylesheets, 0);
  assert.equal(map.roles.primary?.source, '#be123c');
  has(names(map.roles.primary.variables), '--brand@:root', 'variable from an imported cross-origin sheet');
  has(map.roles.primary.literals, '#9f1239', 'literal inside @media of a fetched sheet');
  assert.equal(map.roles.surface?.source, '#fffbf5');
  has(names(map.roles.surface.variables), '--page-bg@:root', 'surface variable');
});

await check('css-in-js.html', { label: 'css-in-js.html (rules only in the CSSOM, one more inserted before detect)', before: () => window.__lateRule() }, (map, stats) => {
  assert.equal(stats.unreadableStylesheets, 0);
  assert.equal(stats.stylesheets, 2, 'the insertRule <style> and the adopted constructed sheet');
  const { primary, surface } = map.roles;
  assert.equal(primary?.source, '#7c3aed', 'primary read from insertRule-only rules');
  for (const hex of ['#7c3aed', '#6d28d9', '#5b21b6']) has(primary.literals, hex, 'primary ramp (incl. the late insertRule and adopted rules)');
  for (const hex of ['#b91c1c', '#fef2f2', '#6b7280', '#1f2937']) lacks(primary.literals, hex, 'not in primary ramp');
  assert.equal(primary.foreground, '#ffffff');
  assert.ok(['#ffffff', '#fcfcfd'].includes(surface?.source), `surface from insertRule rules, got ${surface?.source}`);
});

await check('shoelace.html', {}, (map) => {
  const { primary, secondary } = map.roles;
  assert.equal(primary?.source, '#0284c7');
  has(names(primary.variables), '--sl-color-sky-600@:root, :host, .sl-theme-light', 'primary palette step behind the primary alias');
  // The orange promo colour becomes secondary; the red danger scale is within its hue ramp but is a status scale.
  assert.equal(secondary?.source, '#cd491c');
  has(names(secondary.variables), '--action-color@#promo', 'secondary variable');
  const all = Object.values(map.roles).flatMap((binding) => names(binding.variables));
  for (const step of ['500', '600', '700', '800']) {
    lacks(all, `--sl-color-red-${step}@:root, :host, .sl-theme-light`, 'danger scale joins no role');
    lacks(all, `--sl-color-danger-${step}@:root, :host, .sl-theme-light`, 'danger alias joins no role');
  }
  lacks(all, '--sl-color-green-600@:root, :host, .sl-theme-light', 'success scale joins no role');
  assert.equal(map.roles.accent, undefined, 'no accent guessed from status colours');
});

await browser.close();
local.server.close();
remote.server.close();
if (failures.length > 0) {
  console.error(`FAILED: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('All fixtures passed.');
