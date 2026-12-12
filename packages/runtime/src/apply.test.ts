import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, type ThemeHandle } from './apply.js';
import { HOST_CSS, TOKEN_MAP, mountHost, spec, themeCss } from './test-helpers.js';

const detectTokenMap = vi.hoisted(() => vi.fn());
vi.mock('@right-label/detect', () => ({ detectTokenMap }));

const RED = '#e11d48';
const LOGO = 'http://localhost:3000/tenant/logo.png';
let handle: ThemeHandle | undefined;

beforeEach(() => {
  mountHost();
  detectTokenMap.mockReset();
});

afterEach(() => {
  handle?.remove();
  handle = undefined;
  vi.unstubAllGlobals();
});

describe('applyTheme', () => {
  it('injects one adopted sheet with variables and literal overrides', async () => {
    const hostSheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [hostSheet];
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(document.adoptedStyleSheets).toHaveLength(2);
    expect(document.adoptedStyleSheets[0]).toBe(hostSheet);
    expect(document.querySelector('style[data-right-label]')).toBeNull();
    const css = themeCss();
    expect(css).toContain('--primary: #e11d48');
    expect(css).toMatch(/\.btn \{ background-color: #e11d48; \}/);
    expect(css).toMatch(/\.btn:hover \{ background-color: #[0-9a-f]{6}; \}/);
    expect(css).toMatch(/@media \(min-width:\s*1px\)\s*\{\s*\.banner \{ border-top-color: rgb\(225 29 72 \/ 0\.5\); \}/);
    expect(handle.tokenMap).toBe(TOKEN_MAP);
    expect(handle.warnings).toEqual(expect.any(Array));
  });

  it('marks tier 1 !important, as the server does, so a host inline value cannot win after load', async () => {
    document.documentElement.style.setProperty('--primary', '#2563eb');
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(themeCss()).toMatch(/--primary: #e11d48 !important;/);
    document.documentElement.style.removeProperty('--primary');
  });

  it('warnings reflect the latest compile after update()', async () => {
    const primary = { source: '#2563eb', variables: [], literals: [], foreground: '#ffffff' };
    handle = await applyTheme(spec('#1e3a8a'), { tokenMap: { ...TOKEN_MAP, roles: { primary } } });
    expect(handle.warnings).toEqual([]);
    handle.update(spec('#fde047'));
    expect(handle.warnings).toMatchObject([{ role: 'primary', foreground: '#ffffff', background: '#fde047', fixed: false }]);
    handle.update(spec('#ffffff'));
    expect(handle.warnings).toMatchObject([{ role: 'primary', background: '#ffffff' }]);
    handle.update(spec('#1e3a8a'));
    expect(handle.warnings).toEqual([]);
  });

  it('leaves unmapped colours alone apart from the cascade-order echo', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    const css = themeCss();
    expect(css).toMatch(/\.btn-danger \{ background-color: #dc2626; \}/);
    expect(css).not.toContain('color: #ffffff');
    expect(css).not.toMatch(/font|display|margin|padding/);
  });

  it('does not load detection in pinned mode', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(detectTokenMap).not.toHaveBeenCalled();
  });

  it('detects the token map when none is pinned, passing the options through', async () => {
    detectTokenMap.mockResolvedValue({ ...TOKEN_MAP, pinned: false });
    const fetchStylesheet = vi.fn(async () => '');
    handle = await applyTheme(spec(RED), { fetchStylesheet });
    expect(detectTokenMap).toHaveBeenCalledTimes(1);
    expect(detectTokenMap.mock.calls[0]?.[0]).toBe(document);
    expect(detectTokenMap.mock.calls[0]?.[1]).toMatchObject({ fetchStylesheet });
    expect(handle.tokenMap.pinned).toBe(false);
    expect(themeCss()).toContain('--primary: #e11d48');
  });

  it('rejects instead of throwing when detection fails, leaving the page untouched', async () => {
    detectTokenMap.mockRejectedValue(new Error('no tokens'));
    const pending = applyTheme(spec(RED));
    await expect(pending).rejects.toThrow('no tokens');
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('update() swaps the spec in place without re-detecting or compounding', async () => {
    detectTokenMap.mockResolvedValue(TOKEN_MAP);
    handle = await applyTheme(spec(RED));
    handle.update(spec('#16a34a'));
    const css = themeCss();
    expect(css).toContain('--primary: #16a34a');
    expect(css).toMatch(/\.btn \{ background-color: #16a34a; \}/);
    expect(css).not.toContain('#e11d48');
    expect(css.match(/\.btn \{/g)).toHaveLength(1);
    expect(document.adoptedStyleSheets).toHaveLength(1);
    expect(detectTokenMap).toHaveBeenCalledTimes(1);
  });

  it('swaps logos through CSS and attributes, and remove() restores everything', async () => {
    const before = document.documentElement.outerHTML;
    handle = await applyTheme(spec(RED, { header: { src: LOGO, alt: 'Tenant' }, favicon: { src: LOGO } }), {
      tokenMap: TOKEN_MAP,
    });
    expect(themeCss()).toContain(`background-image: url("${LOGO}") !important`);
    expect(themeCss()).toMatch(/object-position: -99999px 0(px)? !important/);
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('Tenant');
    expect(document.querySelector('img')?.hasAttribute('src')).toBe(false);
    expect(document.querySelector('link')?.getAttribute('href')).toBe(LOGO);

    handle.update(spec(RED, { favicon: { src: `${LOGO}?v=2` } }));
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('Acme');
    expect(document.querySelector('link')?.getAttribute('href')).toBe(`${LOGO}?v=2`);
    expect(themeCss()).not.toContain('img.logo {');

    handle.remove();
    expect(document.adoptedStyleSheets).toHaveLength(0);
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it('drops hostile logo sources entirely', async () => {
    const before = document.documentElement.outerHTML;
    handle = await applyTheme(
      spec(RED, { header: { src: 'javascript:alert(1)' }, favicon: { src: 'data:text/html,<script>alert(1)</script>' } }),
      { tokenMap: TOKEN_MAP },
    );
    expect(themeCss()).not.toMatch(/javascript|text\/html|img\.logo \{/);
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it('remove() is idempotent, keeps host sheets and disables update()', async () => {
    const hostSheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [hostSheet];
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    handle.remove();
    handle.remove();
    handle.update(spec('#16a34a'));
    expect(document.adoptedStyleSheets).toEqual([hostSheet]);
  });

  it('re-runs tier 2 when the host adds a stylesheet, and re-asserts the favicon', async () => {
    handle = await applyTheme(spec(RED, { favicon: { src: LOGO } }), { tokenMap: TOKEN_MAP });
    const late = document.createElement('style');
    late.textContent = '.late{outline-color:#2563eb}';
    document.head.append(late);
    await vi.waitFor(() => expect(themeCss()).toMatch(/\.late \{ outline-color: #e11d48; \}/));

    document.querySelector('link')?.setAttribute('href', '/favicon-2.ico');
    await vi.waitFor(() => expect(document.querySelector('link')?.getAttribute('href')).toBe(LOGO));
    late.remove();
    await vi.waitFor(() => expect(themeCss()).not.toContain('.late'));
    handle.remove();
    expect(document.querySelector('link')?.getAttribute('href')).toBe('/favicon-2.ico');
  });

  it('themes rules a CSS-in-JS library inserts through the CSSOM after apply (speedy insertRule)', async () => {
    // Emotion/styled-components in production: one empty <style>, rules only via insertRule.
    const emotion = document.createElement('style');
    emotion.setAttribute('data-emotion', 'css');
    document.head.append(emotion);
    emotion.sheet?.insertRule('.css-early{border-left-color:#2563eb}', 0);
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(themeCss()).toMatch(/\.css-early \{ border-left-color: #e11d48; \}/);

    // A re-render inserts a rule and swaps a class name; no <style> node changes.
    const button = document.createElement('button');
    button.className = 'css-a';
    document.body.append(button);
    await new Promise((resolve) => setTimeout(resolve, 120));
    emotion.sheet?.insertRule('.css-late{color:#2563eb}', emotion.sheet.cssRules.length);
    button.className = 'css-late';
    await vi.waitFor(() => expect(themeCss()).toMatch(/\.css-late \{ color: #e11d48; \}/));
    expect(emotion.textContent).toBe('');

    emotion.sheet?.deleteRule(emotion.sheet.cssRules.length - 1);
    document.body.append(document.createElement('div'));
    await vi.waitFor(() => expect(themeCss()).not.toContain('.css-late'));
    handle.remove();
    handle = undefined;
    expect(document.adoptedStyleSheets).toHaveLength(0);
    expect(emotion.sheet?.cssRules).toHaveLength(1);
  });

  it('themes a constructed sheet the host adopts, or edits, after apply', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    const constructed = new CSSStyleSheet();
    constructed.replaceSync('.adopted{background-color:#2563eb}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, constructed];
    document.body.append(document.createElement('div'));
    await vi.waitFor(() => expect(themeCss()).toMatch(/\.adopted \{ background-color: #e11d48; \}/));
    expect(document.adoptedStyleSheets.at(0)).toBe(constructed);

    constructed.insertRule('.adopted-late{color:#1d4ed8}', 1);
    document.body.firstElementChild?.setAttribute('class', 'x');
    await vi.waitFor(() => expect(themeCss()).toContain('.adopted-late'));
    handle.remove();
    handle = undefined;
    expect(document.adoptedStyleSheets).toEqual([constructed]);
  });

  it('does not re-render on host mutations that leave the CSSOM as it was', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    const adopted = document.adoptedStyleSheets.at(-1);
    const replaceSync = vi.spyOn(adopted as CSSStyleSheet, 'replaceSync');
    const getter = vi.spyOn(document, 'styleSheets', 'get');
    document.body.append(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(getter).toHaveBeenCalled();
    expect(replaceSync).not.toHaveBeenCalled();
  });

  it('keeps swapping a logo selected by its alt, through a framework re-render, and remove() is exact', async () => {
    document.body.replaceChildren();
    document.body.innerHTML = '<div id="logo"><img src="/debian.png" alt="Debian"></div>';
    const before = document.documentElement.outerHTML;
    const selector = '#logo img[alt="Debian"]';
    const tokenMap = { ...TOKEN_MAP, logoSlots: [{ kind: 'header', selector, technique: 'img', width: 120, height: 32 }] } as const;
    handle = await applyTheme(spec(RED, { header: { src: LOGO, alt: 'Tenant' } }), { tokenMap });
    expect(themeCss()).toContain(`${selector} { background-image: url("${LOGO}") !important;`);
    expect(document.querySelector(selector)?.getAttribute('aria-label')).toBe('Tenant');

    // A framework replaces the element with a fresh one carrying the host's attributes.
    const fresh = document.createElement('img');
    fresh.setAttribute('src', '/debian.png');
    fresh.setAttribute('alt', 'Debian');
    document.querySelector('#logo')?.replaceChildren(fresh);
    await vi.waitFor(() => expect(fresh.getAttribute('aria-label')).toBe('Tenant'));
    expect(fresh.matches(selector)).toBe(true);

    handle.remove();
    handle = undefined;
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it('stops reacting once removed or when observe is false', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP, observe: false });
    const late = document.createElement('style');
    late.textContent = '.late{outline-color:#2563eb}';
    document.head.append(late);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(themeCss()).not.toContain('.late');
  });

  it('falls back to a <style> element without constructable stylesheets, and never reads it back', async () => {
    vi.stubGlobal(
      'CSSStyleSheet',
      class {
        constructor() {
          throw new TypeError('Illegal constructor');
        }
      },
    );
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    const element = document.querySelector('style[data-right-label]');
    expect(element?.textContent).toContain('.btn{background-color:#e11d48;}');
    handle.update(spec('#2563eb'));
    handle.update(spec(RED));
    expect(element?.textContent?.match(/\.btn\{/g)).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(element?.textContent?.match(/\.btn\{/g)).toHaveLength(1);
    handle.remove();
    expect(document.querySelector('style[data-right-label]')).toBeNull();
    expect(document.head.querySelector('style')?.textContent).toBe(HOST_CSS);
  });

  it('gives the fallback <style> the nonce option, else the page nonce', async () => {
    vi.stubGlobal(
      'CSSStyleSheet',
      class {
        constructor() {
          throw new TypeError('Illegal constructor');
        }
      },
    );
    const fallbackNonce = (): string | undefined =>
      document.querySelector<HTMLStyleElement>('style[data-right-label]')?.nonce;
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP, nonce: 'b3B0aW9u' });
    expect(fallbackNonce()).toBe('b3B0aW9u');
    handle.remove();

    // As a browser shows it after nonce hiding: empty attribute, value in the property.
    const script = document.createElement('script');
    script.setAttribute('nonce', '');
    script.nonce = 'cGFnZQ==';
    document.head.append(script);
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(fallbackNonce()).toBe('cGFnZQ==');
    handle.remove();
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP, nonce: 'b3B0aW9u' });
    expect(fallbackNonce()).toBe('b3B0aW9u');
  });
});
