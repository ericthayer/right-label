// Accessibility audit of <right-label-studio> (WCAG 2.2 AA, automated part).
//
//   node packages/studio/scripts/a11y-audit.mjs [--json]
//
// Builds the demo, serves packages/studio on a local port, and drives both
// variants in both themes with Playwright: axe-core (inside the shadow roots),
// keyboard path and focus indicator contrast, target size, reflow at 320 px,
// reduced motion and live-region wiring. Exits 1 on any failure.
//
// Neither Playwright nor axe-core is a dependency of this repo. They are
// resolved from outside the workspace and the audit is skipped, with a
// message, when either is missing:
//   - Playwright: NODE_PATH / a global install (`require('playwright')`).
//   - axe-core: $AXE_CORE_PATH (path to axe.min.js), else NODE_PATH / global,
//     else $TMPDIR/rl-axe (e.g. `npm i --prefix "$TMPDIR/rl-axe" axe-core@4`).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const studioRoot = fileURLToPath(new URL('..', import.meta.url));
const json = process.argv.includes('--json');

function skip(message) {
  console.log(`a11y-audit: skipped. ${message}`);
  process.exit(0);
}

function resolveFrom(base, id) {
  try {
    return createRequire(join(base, 'noop.js')).resolve(id);
  } catch {
    return null;
  }
}

function findAxe() {
  const fromEnv = process.env['AXE_CORE_PATH'];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  // Deliberately not resolved from the workspace: axe-core is not a dependency.
  const bases = [...(process.env['NODE_PATH'] ?? '').split(':').filter(Boolean), join(tmpdir(), 'rl-axe', 'node_modules')];
  for (const base of bases) {
    const candidate = join(base, 'axe-core', 'axe.min.js');
    if (existsSync(candidate)) return candidate;
  }
  return resolveFrom(join(tmpdir(), 'rl-axe'), 'axe-core/axe.min.js');
}

let playwright;
try {
  playwright = createRequire(import.meta.url)('playwright');
} catch {
  skip('Playwright is not installed globally (require("playwright") failed).');
}
const axePath = findAxe();
if (axePath === null) {
  skip('axe-core not found. Set AXE_CORE_PATH or run: npm i --prefix "$TMPDIR/rl-axe" axe-core@4');
}
const axeSource = readFileSync(axePath, 'utf8');

const built = spawnSync(process.execPath, [join(studioRoot, 'scripts', 'build-demo.mjs')], { stdio: 'inherit' });
if (built.status !== 0) process.exit(built.status ?? 1);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.map': 'application/json', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)).replace(/^([/\\])+/, '');
  const file = join(studioRoot, path);
  if (!file.startsWith(studioRoot) || !existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/demo/index.html`;

const failures = [];
const notes = [];
function fail(criterion, where, message) {
  failures.push({ criterion, where, message });
}

// ---------------------------------------------------------------- in-page helpers

/** Runs in the page: contrast helpers and deep focus lookup. */
const PAGE_HELPERS = `
window.__rl = {
  deepActive() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  },
  rgb(text) {
    const m = /rgba?\\(([^)]+)\\)/.exec(text);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  },
  lum({ r, g, b }) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  },
  ratio(a, b) {
    const [x, y] = [this.lum(a), this.lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  },
  /** Opaque background behind an element: walks up through shadow hosts. */
  backdrop(el) {
    let node = el.parentElement ?? el.getRootNode().host;
    while (node) {
      const c = this.rgb(getComputedStyle(node).backgroundColor);
      if (c && c.a === 1) return c;
      node = node.parentElement ?? (node.getRootNode() instanceof ShadowRoot ? node.getRootNode().host : null);
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  },
  describe(el) {
    if (!el) return 'none';
    const ref = el.getAttribute('data-ref');
    const host = el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host.id : '';
    const name = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) || el.textContent.trim();
    return (host ? host + ' ' : '') + el.tagName.toLowerCase() + (ref ? '[' + ref + ']' : '') + (name ? ' "' + name + '"' : '');
  },
};`;

async function open(page, query) {
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => customElements.get('right-label-studio') !== undefined);
  await page.addScriptTag({ content: axeSource });
  await page.addScriptTag({ content: PAGE_HELPERS });
  await page.waitForTimeout(250); // compile debounce for notices
}

/**
 * `twoStudios`: the demo's side-by-side view puts two studios on one page, so
 * their "Logo"/"Colors" regions repeat by design; landmark-unique (a
 * best-practice rule, not a WCAG criterion) is checked in the single views.
 */
async function runAxe(page, where, twoStudios = false) {
  const result = await page.evaluate(async (twoStudios) => {
    const r = await window.axe.run(
      { include: [['right-label-studio']] },
      {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
        rules: twoStudios ? { 'landmark-unique': { enabled: false } } : {},
      },
    );
    return {
      violations: r.violations.map((v) => ({ id: v.id, tags: v.tags, help: v.help, nodes: v.nodes.map((n) => n.target.join(' >> ')) })),
      incomplete: r.incomplete.map((v) => ({ id: v.id, nodes: v.nodes.length })),
    };
  }, twoStudios);
  for (const v of result.violations) fail(`axe:${v.id}`, where, `${v.help}: ${v.nodes.join(', ')}`);
  if (result.incomplete.length) notes.push(`${where}: axe needs review: ${result.incomplete.map((i) => `${i.id}(${i.nodes})`).join(', ')}`);
}

/** Puts both studios into one named state. */
async function setState(page, state) {
  await page.evaluate(async (state) => {
    for (const studio of document.querySelectorAll('right-label-studio')) {
      const root = studio.shadowRoot;
      if (state === 'empty') {
        studio.tokenMap = null;
        studio.currentLogoSrc = null;
        studio.spec = { version: 1, name: '', colors: {}, logos: {} };
      } else if (state === 'warning') {
        // Accent with white button text the app cannot relabel, and a near-white text colour.
        const map = structuredClone(studio.tokenMap);
        map.roles.accent.foreground = '#ffffff';
        studio.tokenMap = map;
        studio.spec = { ...studio.spec, colors: { ...studio.spec.colors, accent: '#f2b705', primary: '#e8590c' } };
      } else if (state === 'errors') {
        const hex = root.querySelector('[data-role="primary"] .hex');
        hex.focus();
        hex.value = 'nope';
        hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        hex.blur();
        studio.showLogoError('Use a PNG, JPEG, GIF, WebP or SVG image.');
        studio.status = 'Could not save. Try again.';
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }, state);
}

// ---------------------------------------------------------------- checks

async function checkLiveRegions(page, where) {
  const info = await page.evaluate(() => {
    const root = [...document.querySelectorAll('right-label-studio')].find((s) => s.getBoundingClientRect().width > 0).shadowRoot;
    const live = (sel) => {
      const el = root.querySelector(sel);
      return el ? { role: el.getAttribute('role'), live: el.getAttribute('aria-live') } : null;
    };
    return {
      status: live('[data-ref="status"]'),
      notices: live('[data-ref="notices"]'),
      logoError: live('[data-ref="logoError"]'),
      rowError: live('[data-role="primary"] .row-error'),
    };
  });
  const polite = (x) => x && (x.role === 'status' || x.role === 'alert' || x.live === 'polite' || x.live === 'assertive');
  for (const [name, value] of Object.entries(info)) {
    if (!polite(value)) fail('4.1.3 Status Messages', where, `${name} is not a live region`);
  }
}

async function checkNames(page, where) {
  const missing = await page.evaluate(() => {
    const out = [];
    for (const studio of document.querySelectorAll('right-label-studio')) {
      const root = studio.shadowRoot;
      // Every row's "current" swatch carries information (the host's colour) and needs a text alternative.
      for (const cur of root.querySelectorAll('.cur')) {
        const row = cur.closest('.row');
        if (!cur.style.backgroundColor) continue;
        const label = cur.getAttribute('aria-label') ?? cur.textContent;
        if (!label || !/#[0-9a-f]{6}/i.test(label)) out.push(`${studio.id} ${row.dataset.role} current swatch has no text value`);
      }
      for (const pick of root.querySelectorAll('.pick')) {
        const row = pick.closest('.row');
        const label = pick.getAttribute('aria-label') ?? '';
        if (!label) out.push(`${studio.id} ${row.dataset.role} picker has no name`);
      }
    }
    return out;
  });
  for (const m of missing) fail('1.1.1 / 4.1.2 Name, Role, Value', where, m);
}

async function checkKeyboard(page, where) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  const stops = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = window.__rl.deepActive();
      if (!el || el === document.body) return null;
      const inStudio = el.getRootNode() instanceof ShadowRoot;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const outline = window.__rl.rgb(cs.outlineColor);
      const backdrop = window.__rl.backdrop(el);
      const visible = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
      return {
        id: window.__rl.describe(el),
        inStudio,
        visible,
        width: parseFloat(cs.outlineWidth),
        contrast: outline ? window.__rl.ratio(outline, backdrop) : 0,
        obscured: (() => {
          // 2.4.11: the sticky footer must not hide the focused control entirely.
          if (!inStudio) return 'no';
          const footer = el.getRootNode().querySelector('.footer');
          if (!footer || footer.contains(el)) return 'no';
          const f = footer.getBoundingClientRect();
          if (getComputedStyle(footer).position !== 'sticky') return 'no';
          if (r.top >= f.top && r.bottom <= f.bottom) return 'fully';
          return r.bottom > f.top && r.top < f.bottom ? 'partly' : 'no';
        })(),
        top: r.top,
        left: r.left,
        w: r.width,
        h: r.height,
      };
    });
    if (stop === null) break;
    if (stops.length && stops[0].id === stop.id) break;
    stops.push(stop);
  }
  const studioStops = stops.filter((s) => s.inStudio);
  if (studioStops.length === 0) fail('2.1.1 Keyboard', where, 'no focusable studio control reached by Tab');
  for (const s of studioStops) {
    if (!s.visible) fail('2.4.7 Focus Visible', where, `${s.id} has no visible focus outline`);
    if (s.obscured === 'fully') fail('2.4.11 Focus Not Obscured (Minimum)', where, `${s.id} is hidden behind the sticky footer`);
    if (s.obscured === 'partly') notes.push(`${where}: 2.4.12 (AAA) ${s.id} is partly behind the sticky footer`);
    if (!s.visible) continue;
    if (s.contrast < 3) fail('2.4.13 Focus Appearance (AAA, advisory) / 1.4.11', where, `${s.id} focus outline is ${s.contrast.toFixed(2)}:1`);
  }
  // Shift+Tab must walk back out (no trap).
  for (let i = 0; i < studioStops.length + 5; i++) await page.keyboard.press('Shift+Tab');
  const back = await page.evaluate(() => window.__rl.deepActive()?.getRootNode() instanceof ShadowRoot);
  if (back && studioStops.length > 0 && stops.length > studioStops.length) {
    fail('2.1.2 No Keyboard Trap', where, 'Shift+Tab did not leave the studio');
  }
  return studioStops.map((s) => s.id);
}

async function checkTargets(page, where) {
  const small = await page.evaluate(() => {
    const out = [];
    for (const studio of document.querySelectorAll('right-label-studio')) {
      for (const el of studio.shadowRoot.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue; // not rendered
        if (r.width < 24 || r.height < 24) out.push(`${window.__rl.describe(el)} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
      }
    }
    return out;
  });
  for (const m of small) fail('2.5.8 Target Size (Minimum)', where, m);
}

async function checkNonTextContrast(page, where) {
  const low = await page.evaluate(() => {
    const out = [];
    for (const studio of document.querySelectorAll('right-label-studio')) {
      for (const hex of studio.shadowRoot.querySelectorAll('.hex')) {
        const border = window.__rl.rgb(getComputedStyle(hex).borderTopColor);
        const ratio = window.__rl.ratio(border, window.__rl.backdrop(hex));
        if (ratio < 3) out.push(`${studio.id} hex field border ${ratio.toFixed(2)}:1`);
      }
      // A picker with no colour shows no fill, so its outline is all that identifies it.
      for (const pick of studio.shadowRoot.querySelectorAll('.pick.empty')) {
        const swatch = pick.closest('.swatch');
        const shadow = window.__rl.rgb(getComputedStyle(swatch).boxShadow);
        const ratio = shadow ? window.__rl.ratio(shadow, window.__rl.backdrop(swatch)) : 0;
        if (ratio < 3) out.push(`${studio.id} empty ${pick.closest('.row').dataset.role} picker outline ${ratio.toFixed(2)}:1`);
      }
    }
    return out;
  });
  for (const m of low) fail('1.4.11 Non-text Contrast', where, m);
}

/** 1.4.12: user text spacing must not clip or hide content. */
async function checkTextSpacing(page, where) {
  const clipped = await page.evaluate(() => {
    const css = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
    const out = [];
    for (const studio of document.querySelectorAll('right-label-studio')) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      studio.shadowRoot.adoptedStyleSheets = [...studio.shadowRoot.adoptedStyleSheets, sheet];
      for (const el of studio.shadowRoot.querySelectorAll('*')) {
        if (el.getBoundingClientRect().width === 0 || el.closest('.vh') || el.children.length > 0 && !el.matches('.btn')) continue;
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') {
          out.push(`${window.__rl.describe(el)} clips (${el.scrollWidth}>${el.clientWidth})`);
        }
      }
      studio.shadowRoot.adoptedStyleSheets = studio.shadowRoot.adoptedStyleSheets.slice(0, -1);
    }
    return out;
  });
  for (const m of clipped) fail('1.4.12 Text Spacing', where, m);
}

async function checkReflow(browser, theme) {
  for (const view of ['panel', 'embedded']) {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
    await open(page, `view=${view}&theme=${theme}`);
    await page.addStyleTag({ content: '.panel-frame{width:auto!important}.settings-body{padding:8px!important}.preview{display:none}' });
    await page.waitForTimeout(50);
    const overflow = await page.evaluate(() => {
      const out = [];
      const studio = document.querySelector(`right-label-studio:not([hidden])`);
      for (const s of document.querySelectorAll('right-label-studio')) {
        if (s.getBoundingClientRect().width === 0) continue;
        const width = s.getBoundingClientRect().right;
        for (const el of s.shadowRoot.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.right > width + 1) out.push(`${window.__rl.describe(el)} overflows by ${(r.right - width).toFixed(0)}px`);
        }
      }
      if (document.documentElement.scrollWidth > 320) out.push(`page scrolls horizontally (${document.documentElement.scrollWidth}px)`);
      return studio ? out : ['no studio'];
    });
    for (const m of overflow) fail('1.4.10 Reflow', `${view}/${theme} @320px`, m);
    await page.close();
  }
}

async function checkReducedMotion(browser) {
  const page = await browser.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'view=both');
  const moving = await page.evaluate(() => {
    const out = [];
    for (const studio of document.querySelectorAll('right-label-studio')) {
      for (const el of studio.shadowRoot.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        const t = cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
        const a = cs.animationName !== 'none';
        if (t || a) out.push(window.__rl.describe(el));
      }
    }
    return out;
  });
  for (const m of moving) fail('2.3.3 / prefers-reduced-motion', 'reduce', `${m} still animates`);
  await page.close();
}

async function checkEscape(page, where) {
  const reverted = await page.evaluate(() => {
    const studio = [...document.querySelectorAll('right-label-studio')].find((s) => s.getBoundingClientRect().width > 0);
    const hex = studio.shadowRoot.querySelector('[data-role="primary"] .hex');
    const before = hex.value;
    hex.focus();
    return before;
  });
  await page.keyboard.press('Control+A');
  await page.keyboard.type('#123');
  await page.keyboard.press('Escape');
  const after = await page.evaluate(() => window.__rl.deepActive()?.value);
  if (after !== reverted) fail('Escape behaviour', where, `Escape left "${after}" instead of reverting to "${reverted}"`);
}

// ---------------------------------------------------------------- run

const browser = await playwright.chromium.launch();
const tabOrders = {};
try {
  for (const theme of ['dark', 'light']) {
    for (const state of ['default', 'empty', 'warning', 'errors']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await open(page, `view=both&theme=${theme}`);
      if (state !== 'default') await setState(page, state);
      const where = `both/${theme}/${state}`;
      await runAxe(page, where, true);
      await checkNames(page, where);
      await checkTargets(page, where);
      await checkNonTextContrast(page, where);
      await checkTextSpacing(page, where);
      if (state === 'warning') {
        const warn = await page.evaluate(() => !document.querySelector('right-label-studio').shadowRoot.querySelector('[data-ref="warnNotice"]').hidden);
        if (!warn) notes.push(`${where}: warning notice did not appear; state not exercised`);
      }
      await page.close();
    }
    for (const view of ['panel', 'embedded']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
      await open(page, `view=${view}&theme=${theme}`);
      await runAxe(page, `${view}/${theme}`);
      tabOrders[`${view}/${theme}`] = await checkKeyboard(page, `${view}/${theme}`);
      await checkLiveRegions(page, `${view}/${theme}`);
      await checkEscape(page, `${view}/${theme}`);
      await page.close();
    }
    await checkReflow(browser, theme);
  }
  // 200% zoom: a 1280 px window at 200% is a 640 CSS px viewport.
  const zoomed = await browser.newPage({ viewport: { width: 640, height: 500 }, deviceScaleFactor: 2 });
  await open(zoomed, 'view=panel');
  await zoomed.addStyleTag({ content: '.panel-frame{width:auto!important}' });
  const clipped = await zoomed.evaluate(() => document.documentElement.scrollWidth > 640);
  if (clipped) fail('1.4.4 Resize Text', 'panel @200%', 'page scrolls horizontally');
  await zoomed.close();
  await checkReducedMotion(browser);
} finally {
  await browser.close();
  server.close();
}

if (json) {
  console.log(JSON.stringify({ failures, notes, tabOrders }, null, 2));
} else {
  for (const [key, order] of Object.entries(tabOrders)) console.log(`Tab order ${key}:\n  ${order.join('\n  ')}`);
  for (const n of notes) console.log(`note: ${n}`);
  for (const f of failures) console.log(`FAIL ${f.criterion} [${f.where}] ${f.message}`);
  console.log(failures.length === 0 ? 'a11y-audit: all checks passed.' : `a11y-audit: ${String(failures.length)} failure(s).`);
}
process.exit(failures.length === 0 ? 0 : 1);
