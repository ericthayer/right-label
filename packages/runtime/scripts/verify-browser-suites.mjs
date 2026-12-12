/**
 * Browser suites for cascade order around unreadable var() shorthands and for
 * logo slots (alt-based selectors, responsive boxes, framework re-renders).
 * Run by verify-browser.mjs, which passes its page and assertion helpers.
 */

const ROSE_RGB = 'rgb(225, 29, 72)';
const LINE_RGB = 'rgb(222, 226, 230)';
const RED_RGB = 'rgb(255, 0, 0)';
const TENANT_LOGO = 'tenant-logo.svg';

export const CASCADE_MAP = {
  version: 1,
  pinned: true,
  roles: { primary: { source: '#2563eb', variables: [], literals: ['#0d6efd'] } },
  logoSlots: [],
};

export const LOGO_MAP = {
  version: 1,
  pinned: true,
  roles: {},
  logoSlots: [
    { kind: 'header', selector: '#logo img[alt="Debian"]', technique: 'img', width: 120, height: 32 },
    { kind: 'other', selector: 'img[alt="logo"]', technique: 'img', width: 120, height: 32 },
    { kind: 'other', selector: '.responsive img', technique: 'img', width: 999, height: 9 },
    { kind: 'other', selector: '.vbox img', technique: 'img', width: 255, height: 76 },
    { kind: 'other', selector: '.lazy img.late', technique: 'img', width: 50, height: 50 },
  ],
};

const THEME = (logo) => ({
  version: 1,
  name: 'Rose',
  colors: { primary: '#e11d48' },
  logos: logo ? { header: { src: logo, alt: 'Tenant' }, other: { src: logo, alt: 'Tenant' } } : {},
});

/** Every cell's longhand, keyed by cell, as "var|reset|brand" triples. */
const cells = (page) =>
  page.evaluate(() => {
    const out = {};
    for (const el of document.querySelectorAll('[data-cell]')) {
      (out[el.dataset.cell] ??= {})[el.dataset.want] = getComputedStyle(el).getPropertyValue(el.dataset.prop);
    }
    return out;
  });

export async function cascadeSuite({ open, same, check, css, paintOf }) {
  console.log('\n# cascade.html (later var() shorthands vs re-emitted declarations)');
  const { page, problems } = await open('/cascade.html');
  const paint0 = await paintOf(page);
  same('fixture sanity: corpus repro shows the var() border before theming', await css(page, '#t', 'border-top-color'), LINE_RGB);
  const before = await cells(page);
  await page.evaluate(async (tokenMap) => {
    window.theme = await RightLabel.applyTheme({ version: 1, name: 'Rose', colors: { primary: '#e11d48' }, logos: {} }, { tokenMap });
  }, CASCADE_MAP);
  same('corpus repro: var() border-top-color still wins after apply', await css(page, '#t', 'border-top-color'), LINE_RGB);
  same('corpus repro with an !important brand rule: var() still wins', await css(page, '#t-i', 'border-top-color'), LINE_RGB);
  check('corpus repro: the brand rule itself is themed', (await css(page, '.brand-i', 'border-top-color')) !== 'rgb(13, 110, 253)');
  const after = await cells(page);
  for (const family of ['bt', 'b', 'bbe', 'o', 'bg', 'cr', 'td']) {
    const names = Object.keys(after).filter((name) => name.startsWith(`${family}-`));
    const want = Object.fromEntries(names.map((name) => [name, { var: LINE_RGB, reset: RED_RGB, brand: ROSE_RGB }]));
    const got = Object.fromEntries(names.map((name) => [name, after[name]]));
    same(`${family}: var() shorthand wins, reset re-emitted, brand themed (plain/@media/@layer, normal/!important)`, JSON.stringify(got), JSON.stringify(want));
  }
  same('every var() cell is exactly as before apply', JSON.stringify(Object.values(after).map((c) => c.var)), JSON.stringify(Object.values(before).map((c) => c.var)));
  await page.evaluate(() => window.theme.remove());
  same('remove(): every computed colour restored exactly', await paintOf(page), paint0);
  same('no CSP violation or page error', problems.join('; '), '');
  await page.close();
}

const boxes = (page) =>
  page.evaluate(() =>
    JSON.stringify(Array.from(document.querySelectorAll('header img, footer img, .below'), (img) => {
      const { width, height, x, y } = img.getBoundingClientRect();
      return [img.className || img.alt, x, y, width, height];
    })),
  );
const vboxes = (page) => page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll('.vbox img, .below'), (e) => e.getBoundingClientRect().toJSON())));
/** Pixels within 8 per channel of `rgb` in a base64 PNG screenshot, decoded by the page itself. */
const countPixels = (page, png, rgb) =>
  page.evaluate(async ([data, [r, g, b]]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let n = 0;
    for (let i = 0; i < pixels.length; i += 4) if (Math.abs(pixels[i] - r) < 8 && Math.abs(pixels[i + 1] - g) < 8 && Math.abs(pixels[i + 2] - b) < 8) n++;
    return n;
  }, [png, rgb]);
/** The swapped logo an img slot paints: the tenant logo is a background over the hidden host image. */
const content = (page, selector) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundImage, selector);
const loaded = (page) => page.waitForFunction(() => Array.from(document.images).every((img) => !img.src || img.complete));

export async function logoSuite({ open, same, check, paintOf, layoutOf }) {
  console.log('\n# logos.html (alt-based selectors, responsive boxes, re-render)');
  const { page, problems } = await open('/logos.html');
  await loaded(page);
  await page.setViewportSize({ width: 500, height: 700 });
  const narrow0 = await boxes(page);
  await page.setViewportSize({ width: 1400, height: 700 });
  const wide0 = await boxes(page);
  const html0 = await page.content();
  const paint0 = await paintOf(page);
  const layout0 = await layoutOf(page);
  const vbox0 = await vboxes(page);
  const shots0 = await Promise.all(['#logo img', 'footer img', '.rlogo'].map(async (s) => (await page.locator(s).screenshot()).toString('base64')));
  check('fixture sanity: responsive logo differs between the two widths', narrow0 !== wide0);

  await page.evaluate(async ([spec, tokenMap]) => {
    window.theme = await RightLabel.applyTheme(spec, { tokenMap });
  }, [THEME(TENANT_LOGO), LOGO_MAP]);
  const url = (await content(page, '#logo img')) ?? '';
  check('img[alt="Debian"] slot: logo swapped (paints the tenant logo)', url.includes(TENANT_LOGO), url);
  check('img[alt="logo"] slot: logo swapped', ((await content(page, 'footer img')) ?? '').includes(TENANT_LOGO));
  same('alt-based selectors still match after apply', await page.evaluate(() => [document.querySelectorAll('#logo img[alt="Debian"]').length, document.querySelectorAll('img[alt="logo"]').length].join()), '1,1');
  same('alt-based slots are named through aria-label', await page.evaluate(() => [document.querySelector('#logo img').getAttribute('aria-label'), document.querySelector('footer img').getAttribute('aria-label')].join()), 'Tenant,Tenant');
  same('other slots get alt as before', await page.getAttribute('.rlogo', 'alt'), 'Tenant');
  const shots = await Promise.all(['#logo img', 'footer img', '.rlogo'].map(async (s) => (await page.locator(s).screenshot()).toString('base64')));
  check('every swapped logo shows new pixels', shots.every((shot, at) => shot !== shots0[at]));
  same('the host image is hidden, not painted under the new logo (no #2563eb pixel left)', await countPixels(page, shots[2], [37, 99, 235]), 0);
  check('fixture sanity: the unthemed logo is #2563eb', (await countPixels(page, shots0[2], [37, 99, 235])) > 1000);
  same('every logo box unchanged at 1400px', await boxes(page), wide0);
  // Corpus repro (Shoelace, Element Plus): naturalWidth/Height round a viewBox-only SVG's fractional size.
  same('viewBox-only SVG logos keep their exact box, and nothing below moves', await vboxes(page), vbox0);
  same('fonts and boxes byte-identical at 1400px', await layoutOf(page), layout0);
  await page.setViewportSize({ width: 500, height: 700 });
  same('responsive logos keep resizing: every box as unthemed at 500px', await boxes(page), narrow0);
  await page.setViewportSize({ width: 1400, height: 700 });
  same('and back at 1400px', await boxes(page), wide0);

  // An image that only gets its source after the theme is applied keeps the box it would have had.
  await page.evaluate(() => {
    document.getElementById('lazy').hidden = false;
    for (const img of document.querySelectorAll('.lazy img')) img.src = 'wide-logo.svg';
  });
  await loaded(page);
  await page.waitForTimeout(50);
  same('logo loaded after apply: box matches the same image outside any slot', await page.evaluate(() => JSON.stringify(['.late', '.twin'].map((s) => {
    const { width, height } = document.querySelector(s).getBoundingClientRect();
    return [width, height];
  }).reduce((a, b) => (JSON.stringify(a) === JSON.stringify(b) ? 'same' : `${a} vs ${b}`)))), '"same"');
  check('logo loaded after apply is swapped', ((await content(page, '.late')) ?? '').includes(TENANT_LOGO));
  await page.evaluate(() => {
    document.getElementById('lazy').hidden = true;
    for (const img of document.querySelectorAll('.lazy img')) img.removeAttribute('src');
  });
  await page.waitForTimeout(50);

  // A framework re-render: the logo element is replaced by a fresh one with the host's attributes.
  await page.evaluate(() => {
    const fresh = document.createElement('img');
    fresh.setAttribute('src', 'logo.svg');
    fresh.setAttribute('alt', 'Debian');
    document.querySelector('#logo').replaceChildren(fresh);
  });
  await page.waitForTimeout(50);
  check('re-rendered logo element is swapped again', ((await content(page, '#logo img')) ?? '').includes(TENANT_LOGO));
  same('re-rendered logo element is named again, selector still matches', await page.evaluate(() => document.querySelector('#logo img[alt="Debian"]')?.getAttribute('aria-label') ?? null), 'Tenant');
  same('re-rendered logo box unchanged', await boxes(page), wide0);

  await page.evaluate(() => window.theme.remove());
  same('remove(): DOM serialisation identical to before', await page.content(), html0);
  same('remove(): every computed value restored', await paintOf(page), paint0);
  same('remove(): boxes restored', await boxes(page), wide0);
  same('no CSP violation or page error', problems.join('; '), '');
  await page.close();
}

/** Which images paint the tenant logo, by id: `own`, `sponsor`, `partner`, `footer-partner`, `late`. */
const tenantPainted = (page) =>
  page.evaluate((logo) => Array.from(document.images).filter((img) => getComputedStyle(img).backgroundImage.includes(logo)).map((img) => img.id || 'own').join(), TENANT_LOGO);

/**
 * Corpus repro (Element Plus): a header logo plus look-alike sponsor and
 * partner images that a naive selector also matches. The tenant logo may only
 * ever land on the host's own logo.
 */
export async function lookalikeSuite({ open, same, check }) {
  console.log('\n# lookalikes.html (header logo plus sponsor/partner images a naive selector matches)');
  const { page, problems } = await open('/lookalikes.html');
  await loaded(page);
  const html0 = await page.content();
  same('fixture sanity: the naive selector matches the logo and three look-alikes', await page.evaluate(() => document.querySelectorAll('img.logo').length), 4);
  const apply = (logoSlots) =>
    page.evaluate(async ([spec, tokenMap]) => {
      window.theme?.remove();
      window.theme = await RightLabel.applyTheme(spec, { tokenMap });
    }, [THEME(TENANT_LOGO), { version: 1, pinned: true, roles: {}, logoSlots }]);
  const slot = (selector, kind, extra = {}) => ({ kind, selector, technique: 'img', width: 120, height: 32, ...extra });

  await apply([slot('img.logo', 'header')]);
  same('naive header selector, no recorded count: only the header logo is painted', await tenantPainted(page), 'own');
  same('naive header selector: only the header logo is renamed', await page.evaluate(() => Array.from(document.images, (img) => img.getAttribute('alt')).join()), 'Tenant,Sponsor,Partner,Partner');
  await page.evaluate(() => {
    const img = Object.assign(document.createElement('img'), { id: 'late', className: 'logo', src: 'logo.svg' });
    document.getElementById('later').append(img);
  });
  await loaded(page);
  await page.waitForTimeout(50);
  same('a look-alike rendered after apply is not painted either', await tenantPainted(page), 'own');
  await page.evaluate(() => document.getElementById('late').remove());

  await apply([slot('img.logo', 'header', { matches: 1 })]);
  same('detected header slot (matches: 1): header logo painted, look-alikes not', await tenantPainted(page), 'own');
  await apply([slot('main img.logo', 'header', { matches: 1 })]);
  same('header slot matching two look-alikes where detect saw one: refused, nothing painted', await tenantPainted(page), '');
  await apply([slot('img.logo', 'other', { matches: 1 })]);
  same('other slot matching four where detect saw one: refused, nothing painted', await tenantPainted(page), '');
  same('refused slots leave every alt untouched', await page.evaluate(() => Array.from(document.images, (img) => img.getAttribute('alt')).join()), 'Acme,Sponsor,Partner,Partner');
  await apply([slot('img.logo', 'other', { matches: 4 })]);
  check('a slot within its recorded count is painted in full', (await tenantPainted(page)) === 'own,sponsor,partner,footer-partner');

  await page.evaluate(() => window.theme.remove());
  same('remove(): DOM serialisation identical to before', await page.content(), html0);
  same('no CSP violation or page error', problems.join('; '), '');
  await page.close();
}

/** Every element whose computed background paints the tenant logo, by id (or class). */
const paintedWithTenant = (page) =>
  page.evaluate((logo) => Array.from(document.querySelectorAll('body *')).filter((el) => getComputedStyle(el).backgroundImage.includes(logo)).map((el) => el.id || el.className).join(), TENANT_LOGO);

/**
 * Auto mode on a page without a header landmark (M1-9): the header is a
 * sticky div, with a sponsor look-alike in the bar itself, a partner in the
 * sidebar, a partner wall near the top and a partner in the page foot. Detect
 * names the bar as the slot's region, and the tenant logo lands on the
 * host's own logo only: first an image logo, then a text wordmark.
 */
export async function noLandmarkSuite({ open, same, check, layoutOf }) {
  console.log('\n# no-landmark.html (header logo in a div bar, sponsor and partner look-alikes, auto mode)');
  const { page, problems } = await open('/no-landmark.html');
  await loaded(page);
  const html0 = await page.content();
  const layout0 = await layoutOf(page);
  same('fixture sanity: no header landmark, seven look-alike images', await page.evaluate(() => `${document.querySelectorAll('header,[role=banner]').length}/${document.querySelectorAll('img.logo').length}`), '0/8');
  const auto = () =>
    page.evaluate(async (logo) => {
      window.theme?.remove();
      window.theme = await RightLabel.applyTheme({ version: 1, name: 'Tenant', colors: {}, logos: { header: { src: logo, alt: 'Tenant' } } });
      return window.theme.tokenMap.logoSlots.filter((slot) => slot.kind === 'header');
    }, TENANT_LOGO);

  const slots = await auto();
  await loaded(page);
  same('image logo: one header slot, an img confined to the bar', JSON.stringify(slots.map(({ technique, region, matches }) => ({ technique, region, matches }))), JSON.stringify([{ technique: 'img', region: '#bar', matches: 1 }]));
  same('image logo: only the host logo is painted (not the sponsor in the bar, the sidebar, the wall or the foot)', await paintedWithTenant(page), 'own');
  same('image logo: fonts and boxes unchanged', await layoutOf(page), layout0);
  await page.evaluate(() => {
    const img = Object.assign(document.createElement('img'), { id: 'late', className: 'logo', src: 'logo.svg', alt: 'Acme' });
    document.getElementById('later').append(img);
  });
  await loaded(page);
  await page.waitForTimeout(50);
  same('image logo: a look-alike rendered after apply is not painted', await paintedWithTenant(page), 'own');
  await page.evaluate(() => {
    window.theme.remove();
    document.getElementById('late').remove();
  });
  same('image logo: remove() leaves the DOM as before', await page.content(), html0);

  // The same bar with a text wordmark and no image: `<a href="/">Acme</a>`, and a sponsor link named like the site.
  await page.evaluate(() => {
    document.getElementById('own').replaceWith('Acme');
    const sponsor = document.querySelector('a.sponsor');
    sponsor.className = 'brand';
    sponsor.replaceChildren('Acme');
  });
  const html1 = await page.content();
  const layout1 = await layoutOf(page);
  const color1 = await page.evaluate(() => getComputedStyle(document.querySelector('a.home')).color);
  const words = await auto();
  same('text wordmark: one header slot, text, confined to the bar', JSON.stringify(words.map(({ technique, selector, region }) => ({ technique, selector, region }))), JSON.stringify([{ technique: 'text', selector: 'a.home', region: '#bar' }]));
  same('text wordmark: only the home link is painted, not the sponsor named like the site', await paintedWithTenant(page), 'home');
  same('text wordmark: its text is hidden through the fill colour, its colour untouched', await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('a.home'));
    return `${style.webkitTextFillColor}|${style.color}`;
  }), `rgba(0, 0, 0, 0)|${color1}`);
  same('text wordmark: the sponsor keeps its text', await page.evaluate(() => getComputedStyle(document.querySelector('a.brand')).webkitTextFillColor), color1);
  same('text wordmark: fonts and boxes unchanged', await layoutOf(page), layout1);
  await page.evaluate(() => window.theme.remove());
  same('text wordmark: remove() leaves the DOM as before', await page.content(), html1);
  check('text wordmark: remove() restores the text', (await page.evaluate(() => getComputedStyle(document.querySelector('a.home')).webkitTextFillColor)) === color1);
  same('no page error', problems.join('; '), '');
  await page.close();
}

export const CSS_IN_JS_MAP = {
  version: 1,
  pinned: true,
  roles: { primary: { source: '#2563eb', variables: [], literals: ['#1d4ed8'] } },
  logoSlots: [],
};

/**
 * CSS-in-JS: rules that exist only in the CSSOM (an Emotion-like speedy
 * `insertRule` sheet and an adopted constructed sheet), present before apply
 * and added after it. remove() is compared with a reference page that ran the
 * same host steps untouched.
 */
export async function cssInJsSuite({ open, same, check, css, paintOf, layoutOf }) {
  console.log('\n# css-in-js.html (Emotion-like insertRule sheet + adopted constructed sheet, before and after apply)');
  const STEPS = ['mount', 'restyle', 'adopt', 'grow'];
  const run = (page, steps) => page.evaluate((names) => names.forEach((name) => window.hostSteps[name]()), steps);
  const themed = (page, selector, prop) =>
    page.waitForFunction(([s, p, want]) => document.querySelector(s) && getComputedStyle(document.querySelector(s)).getPropertyValue(p) === want, [selector, prop, ROSE_RGB], { timeout: 3000 }).catch(() => {});

  // Reference: the same host, the same steps, never themed.
  const reference = await open('/css-in-js.html');
  const layoutHost0 = await layoutOf(reference.page);
  await run(reference.page, STEPS);
  const paintRef = await paintOf(reference.page);
  const layoutRef = await layoutOf(reference.page);
  await reference.page.close();

  const { page, problems } = await open('/css-in-js.html');
  same('fixture sanity: no CSS text in the DOM, rules only via insertRule', await page.evaluate(() => `${document.querySelector('style[data-emotion]').textContent.length}/${document.querySelector('style[data-emotion]').sheet.cssRules.length}`), '0/4');
  same('fixture sanity: early button is brand blue', await css(page, '#early', 'background-color'), 'rgb(37, 99, 235)');
  await page.evaluate(async (tokenMap) => {
    window.theme = await RightLabel.applyTheme({ version: 1, name: 'Rose', colors: { primary: '#e11d48' }, logos: {} }, { tokenMap });
  }, CSS_IN_JS_MAP);
  same('rule inserted before apply: background themed', await css(page, '#early', 'background-color'), ROSE_RGB);
  check('rule inserted before apply: ramp border themed', (await css(page, '#early', 'border-top-color')) !== 'rgb(29, 78, 216)');
  same('rule inserted before apply: danger red unchanged', await css(page, '#danger', 'background-color'), 'rgb(220, 38, 38)');
  same('rule inserted before apply: muted grey unchanged', await css(page, '#muted', 'color'), 'rgb(107, 114, 128)');
  same('fonts and boxes byte-identical after apply', await layoutOf(page), layoutHost0);

  await run(page, ['mount']);
  await themed(page, '#late', 'background-color');
  same('insertRule after apply + new element: themed', await css(page, '#late', 'background-color'), ROSE_RGB);
  await run(page, ['restyle']);
  await themed(page, '#muted', 'outline-color');
  same('insertRule after apply + class swap only: themed', await css(page, '#muted', 'outline-color'), ROSE_RGB);
  await run(page, ['adopt']);
  await themed(page, '#early', 'border-bottom-color');
  same('constructed sheet adopted after apply: themed', await css(page, '#early', 'border-bottom-color'), ROSE_RGB);
  same('runtime sheet still adopted last', await page.evaluate(() => document.adoptedStyleSheets.at(-1) !== window.hostSteps.constructed && document.adoptedStyleSheets.length === 2), true);
  await run(page, ['grow']);
  await themed(page, '#danger', 'text-decoration-color');
  same('rule inserted into the adopted sheet after apply: themed', await css(page, '#danger', 'text-decoration-color'), ROSE_RGB);
  same('danger red still unchanged', await css(page, '#danger', 'background-color'), 'rgb(220, 38, 38)');
  same('fonts and boxes identical to the untouched reference while themed', await layoutOf(page), layoutRef);
  same('host rules untouched (no CSS text, 6 inserted rules)', await page.evaluate(() => `${document.querySelector('style[data-emotion]').textContent.length}/${document.querySelector('style[data-emotion]').sheet.cssRules.length}`), '0/6');

  await page.evaluate(() => window.theme.remove());
  same('remove(): every computed value identical to the untouched reference', await paintOf(page), paintRef);
  same('remove(): only the host constructed sheet stays adopted', await page.evaluate(() => document.adoptedStyleSheets.length === 1 && document.adoptedStyleSheets[0] === window.hostSteps.constructed), true);
  await page.evaluate(() => {
    const tag = document.querySelector('style[data-emotion]');
    tag.sheet.insertRule('.css-after{color:#2563eb}', tag.sheet.cssRules.length);
    document.getElementById('muted').className = 'css-after';
  });
  await page.waitForTimeout(400);
  same('remove(): observers disconnected (rule inserted after remove() not themed)', await css(page, '#muted', 'color'), 'rgb(37, 99, 235)');
  same('no CSP violation or page error', problems.join('; '), '');
  await page.close();

  // Auto mode: detect reads the CSSOM-only rules, runtime themes later ones.
  const auto = await open('/css-in-js.html');
  const paintAuto0 = await paintOf(auto.page);
  const map = await auto.page.evaluate(async () => {
    window.theme = await RightLabel.applyTheme({ version: 1, name: 'Rose', colors: { primary: '#e11d48' }, logos: {} });
    return window.theme.tokenMap;
  });
  same('auto: detect finds the primary in insertRule-only CSS', map.roles.primary?.source, '#2563eb');
  same('auto: early button themed', await css(auto.page, '#early', 'background-color'), ROSE_RGB);
  same('auto: danger red unchanged', await css(auto.page, '#danger', 'background-color'), 'rgb(220, 38, 38)');
  await run(auto.page, ['mount']);
  await themed(auto.page, '#late', 'background-color');
  same('auto: rule inserted after apply themed', await css(auto.page, '#late', 'background-color'), ROSE_RGB);
  await auto.page.evaluate(() => {
    window.theme.remove();
    document.getElementById('late').remove();
  });
  same('auto: remove() restores everything', await paintOf(auto.page), paintAuto0);
  same('auto: no CSP violation or page error', auto.problems.join('; '), '');
  await auto.page.close();
}

export const CSP_NONCE = 'cnVudGltZS1jc3AtMQ==';
const STRICT = "default-src 'none'; script-src 'self'; img-src 'self' data:; connect-src 'self'";
/** Paths served from fixtures/csp.html with these Content-Security-Policy headers. No 'unsafe-inline' anywhere. */
export const CSP_POLICIES = {
  '/csp-self.html': `${STRICT}; style-src 'self'`,
  '/csp-nonce.html': `${STRICT}; style-src 'self' 'nonce-${CSP_NONCE}'`,
};

/** Installed before any page script: every violation the page reports. */
function recordViolations() {
  globalThis.__violations = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    globalThis.__violations.push(`${event.effectiveDirective} ${event.blockedURI || '(inline)'}`);
  });
}

/** Runs `<right-label-theme>` through apply (rose), update (green) and removal; returns the button colour after each. */
const runElement = (page, nonce) =>
  page.evaluate(async (nonce) => {
    RightLabel.defineThemeElement();
    const element = document.createElement('right-label-theme');
    if (nonce) element.setAttribute('nonce', nonce);
    const next = () =>
      new Promise((done, fail) => {
        element.addEventListener('theme-applied', done, { once: true });
        element.addEventListener('theme-error', (event) => fail(event.detail), { once: true });
      });
    const primary = () => getComputedStyle(document.querySelector('#primary')).backgroundColor;
    element.setAttribute('token-map', '/map-variables.json');
    element.setAttribute('src', '/theme-rose.json');
    let applied = next();
    document.body.append(element);
    await applied;
    const first = primary();
    applied = next();
    element.setAttribute('src', '/theme-green.json');
    await applied;
    const second = primary();
    element.remove();
    return [first, second, primary()].join(' | ');
  }, nonce);

/**
 * Strict CSP without 'unsafe-inline': applies, updates and removes a theme
 * (applyTheme, `<right-label-theme>`, auto mode, and the `<style>` fallback for
 * browsers without constructable stylesheets) while a securitypolicyviolation
 * listener records every violation.
 */
export async function cspSuite({ browser, origin, same, check, paintOf, themes }) {
  const { rose, green, tokenMap } = themes;
  const GREEN_RGB = 'rgb(22, 163, 74)';
  const BLUE_RGB = 'rgb(37, 99, 235)';
  for (const [path, policy] of Object.entries(CSP_POLICIES)) {
    const nonced = policy.includes('nonce-');
    console.log(`\n# ${path} (strict CSP header: ${policy})`);
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(recordViolations);
    await page.goto(`${origin}${path}`, { waitUntil: 'load' });
    // Violation events are queued as tasks: let any pending one arrive before reading.
    const violations = async () => {
      await page.waitForTimeout(100);
      return page.evaluate(() => globalThis.__violations.splice(0).join('; '));
    };
    const primary = () => page.evaluate(() => getComputedStyle(document.querySelector('#primary')).backgroundColor);
    const paint0 = await paintOf(page);
    same('fixture sanity: the page itself raises no violation', await violations(), '');
    const blocked = await page.evaluate(() => {
      const probe = Object.assign(document.createElement('style'), { textContent: '#primary{outline-color:red}' });
      document.head.append(probe);
      const applied = getComputedStyle(document.querySelector('#primary')).outlineColor === 'rgb(255, 0, 0)';
      probe.remove();
      return !applied;
    });
    check('fixture sanity: CSP header in force (inline <style> blocked and reported)', blocked && (await violations()).includes('style-src-elem'));

    await page.evaluate(async ([spec, map]) => {
      window.theme = await RightLabel.applyTheme(spec, { tokenMap: map });
    }, [rose, tokenMap]);
    same('applyTheme: themed', await primary(), ROSE_RGB);
    check('applyTheme: data: logo painted', (await page.evaluate(() => getComputedStyle(document.querySelector('img.logo')).backgroundImage)).startsWith('url("data:image/svg+xml'));
    await page.evaluate((spec) => window.theme.update(spec), green);
    same('update(): follows the new spec', await primary(), GREEN_RGB);
    await page.evaluate(() => window.theme.remove());
    same('remove(): every computed value restored', await paintOf(page), paint0);
    same('applyTheme apply/update/remove: zero CSP violations', await violations(), '');

    same('<right-label-theme>: fetch, apply, update, remove', await runElement(page, null), `${ROSE_RGB} | ${GREEN_RGB} | ${BLUE_RGB}`);
    same('<right-label-theme>: zero CSP violations', await violations(), '');

    await page.evaluate(async (spec) => {
      window.theme = await RightLabel.applyTheme(spec);
    }, rose);
    same('auto mode (detect): themed', await primary(), ROSE_RGB);
    await page.evaluate(() => window.theme.remove());
    same('auto mode: remove() restores everything', await paintOf(page), paint0);
    same('auto mode apply/remove: zero CSP violations', await violations(), '');

    // Browsers without constructable stylesheets (Safari < 16.4, Firefox < 101) get a <style> element.
    await page.evaluate(() => {
      window.RealCSSStyleSheet = window.CSSStyleSheet;
      window.CSSStyleSheet = function () {
        throw new TypeError('Illegal constructor');
      };
    });
    if (nonced) {
      await page.evaluate(async ([spec, map, nonce]) => {
        window.theme = await RightLabel.applyTheme(spec, { tokenMap: map, nonce });
      }, [rose, tokenMap, CSP_NONCE]);
      same('<style> fallback with the nonce option: themed', await primary(), ROSE_RGB);
      await page.evaluate((spec) => window.theme.update(spec), green);
      same('<style> fallback: update() follows', await primary(), GREEN_RGB);
      await page.evaluate(() => window.theme.remove());
      same('<style> fallback: remove() restores everything', await paintOf(page), paint0);
      same('<style> fallback with nonce option: zero CSP violations', await violations(), '');
      same('<right-label-theme nonce> on the <style> fallback: apply, update, remove', await runElement(page, CSP_NONCE), `${ROSE_RGB} | ${GREEN_RGB} | ${BLUE_RGB}`);
      same('<right-label-theme nonce> fallback: zero CSP violations', await violations(), '');
    } else {
      await page.evaluate(async ([spec, map]) => {
        window.theme = await RightLabel.applyTheme(spec, { tokenMap: map });
      }, [rose, tokenMap]);
      check("<style> fallback under style-src 'self' without a nonce is blocked (documented: needs a nonce)", (await primary()) === BLUE_RGB && (await violations()).includes('style-src-elem'));
      await page.evaluate(() => window.theme.remove());
    }
    await page.evaluate(() => {
      window.CSSStyleSheet = window.RealCSSStyleSheet;
    });
    same('no page error', errors.join('; '), '');
    await page.close();
  }
}
