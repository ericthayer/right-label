import type { LogoReplacement, LogoSlot } from '@right-label/core';
import { describe, expect, it } from 'vitest';
import { AttributePatches, applyLogoAttributes, logoCss, safeLogoUrl } from './logo.js';

const BASE = 'https://app.test/dash/';
const noBox = (): null => null;

function slot(technique: LogoSlot['technique'], selector = '.logo', kind: LogoSlot['kind'] = 'header'): LogoSlot {
  return { kind, selector, technique, width: 120, height: 32 };
}

function logo(technique: LogoSlot['technique'], src: string, selector?: string, alt?: string): LogoReplacement {
  return { slot: slot(technique, selector), asset: alt === undefined ? { src } : { src, alt } };
}

describe('safeLogoUrl', () => {
  it('accepts http(s), relative and image data URLs', () => {
    expect(safeLogoUrl('https://cdn.test/a.png', BASE)).toBe('https://cdn.test/a.png');
    expect(safeLogoUrl('http://cdn.test/a.png', BASE)).toBe('http://cdn.test/a.png');
    expect(safeLogoUrl('../img/logo.svg?v=2', BASE)).toBe('https://app.test/img/logo.svg?v=2');
    expect(safeLogoUrl('//cdn.test/a.png', BASE)).toBe('https://cdn.test/a.png');
    for (const type of ['png', 'jpeg', 'gif', 'webp', 'svg+xml']) {
      expect(safeLogoUrl(`data:image/${type};base64,AAAA`, BASE)).toBe(`data:image/${type};base64,AAAA`);
    }
    expect(safeLogoUrl('DATA:image/SVG+XML,%3Csvg/%3E', BASE)).toBe('DATA:image/SVG+XML,%3Csvg/%3E');
  });

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'java\tscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xmlx,<svg/>',
    'data:image/bmp;base64,AAAA',
    'data:application/javascript,alert(1)',
    'data:,image/png',
    'vbscript:msgbox(1)',
    'blob:https://app.test/1234',
    'file:///etc/passwd',
    'chrome-extension://abc/x.png',
    'ftp://cdn.test/a.png',
    'http://',
    '',
    '   ',
  ])('rejects %j', (src) => {
    expect(safeLogoUrl(src, BASE)).toBeNull();
  });

  it('rejects non-strings and oversized input', () => {
    expect(safeLogoUrl(undefined, BASE)).toBeNull();
    expect(safeLogoUrl({ toString: () => 'https://x.test/' }, BASE)).toBeNull();
    expect(safeLogoUrl(`data:image/png;base64,${'A'.repeat(2_000_001)}`, BASE)).toBeNull();
  });

  it('rejects relative URLs when the document itself is not http(s)', () => {
    expect(safeLogoUrl('logo.png', 'file:///home/me/index.html')).toBeNull();
    expect(safeLogoUrl('logo.png', 'about:blank')).toBeNull();
  });
});

describe('logoCss', () => {
  it('replaces an img through content and keeps its natural size through size containment', () => {
    const css = logoCss([logo('img', 'https://cdn.test/a.png')], BASE, () => ({ width: 600, height: 60 }));
    expect(css.split('\n')).toEqual([
      '.logo{content:url("https://cdn.test/a.png")!important;object-fit:contain!important;contain:size!important;contain-intrinsic-size:600px 60px!important}',
      ':where(.logo){aspect-ratio:auto 600/60}',
    ]);
    // Never a fixed box: the host's own (responsive) width and height rules keep sizing it.
    expect(css).not.toMatch(/(^|[;{])(width|height):/);
  });

  it('falls back to the slot size when the natural size is unknown, and to no sizing at all', () => {
    for (const box of [null, { width: 0, height: 0 }, { width: Number.NaN, height: 5 }]) {
      expect(logoCss([logo('img', '/a.png')], BASE, () => box)).toContain('contain-intrinsic-size:120px 32px!important}');
    }
    const unsized = { slot: { ...slot('img'), width: 0, height: Number.POSITIVE_INFINITY }, asset: { src: '/a.png' } };
    expect(logoCss([unsized], BASE, noBox)).toBe('.logo{content:url("https://app.test/a.png")!important;object-fit:contain!important}');
  });

  it('paints background-image and inline-svg slots, hiding the svg children', () => {
    const background =
      'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';
    expect(logoCss([logo('background-image', '/a.png', '.brand')], BASE, noBox)).toBe(
      `.brand{background-image:url("https://app.test/a.png")!important;${background}}`,
    );
    expect(logoCss([logo('inline-svg', '/a.svg', 'header svg')], BASE, noBox)).toBe(
      `header svg{background-image:url("https://app.test/a.svg")!important;${background}}\nheader svg>*{opacity:0!important}`,
    );
  });

  it('emits no CSS for favicons, unsafe sources or unsafe selectors', () => {
    expect(logoCss([logo('link-icon', '/a.png', 'link[rel="icon"]')], BASE, noBox)).toBe('');
    expect(logoCss([logo('img', 'javascript:alert(1)')], BASE, noBox)).toBe('');
    expect(logoCss([logo('img', 'data:text/html,<script>1</script>')], BASE, noBox)).toBe('');
    expect(logoCss([logo('img', '/a.png', '.logo{} body{display:none} x')], BASE, noBox)).toBe('');
    expect(logoCss([logo('img', '/a.png', '.a /* ')], BASE, noBox)).toBe('');
  });

  it('cannot be broken out of through the URL', () => {
    const hostile = [
      'https://x.test/a.png");} body{display:none} .x{content:url("',
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>\\");}*{color:red}',
      'https://x.test/\\"); background: red; (',
    ];
    for (const src of hostile) {
      const css = logoCss([logo('background-image', src)], BASE, noBox);
      const background =
        'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';
      const match = /^\.logo\{background-image:url\("(.*)"\)!important;(.*)\}$/s.exec(css);
      expect(match?.[2]).toBe(background);
      // Inside the string every quote, backslash and newline is a hex escape.
      expect(match?.[1]).toMatch(/^(?:[^"\\\n]|\\[0-9a-f]+ )*$/);
    }
  });
});

describe('applyLogoAttributes', () => {
  function page(html: string): Document {
    const doc = document.implementation.createHTMLDocument('t');
    doc.head.innerHTML = '<base href="https://app.test/dash/">' + html;
    return doc;
  }

  it('sets the favicon href and restores the original', () => {
    const doc = page('<link rel="icon" href="/favicon.ico"><link rel="shortcut icon">');
    const patches = new AttributePatches();
    const logos = [logo('link-icon', 'https://cdn.test/fav.png', 'link[rel~="icon"]')];
    applyLogoAttributes(doc, logos, patches);
    const [first, second] = Array.from(doc.querySelectorAll('link'));
    expect(first?.getAttribute('href')).toBe('https://cdn.test/fav.png');
    expect(second?.getAttribute('href')).toBe('https://cdn.test/fav.png');
    patches.restore();
    expect(first?.getAttribute('href')).toBe('/favicon.ico');
    expect(second?.hasAttribute('href')).toBe(false);
  });

  it('swaps a favicon whatever size the slot records, including none', () => {
    for (const side of [0, 32, 180]) {
      const doc = page('<link rel="icon" href="/favicon.ico">');
      const slot = { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: side, height: side } as const;
      applyLogoAttributes(doc, [{ slot, asset: { src: 'https://cdn.test/fav.png' } }], new AttributePatches());
      expect(doc.querySelector('link')?.getAttribute('href')).toBe('https://cdn.test/fav.png');
      expect(logoCss([{ slot, asset: { src: 'https://cdn.test/fav.png' } }], BASE, () => null)).toBe('');
    }
  });

  it('re-asserts after the host rewrites the href and restores the host’s latest value', () => {
    const doc = page('<link rel="icon" href="/favicon.ico">');
    const patches = new AttributePatches();
    const logos = [logo('link-icon', 'https://cdn.test/fav.png', 'link[rel="icon"]')];
    const link = doc.querySelector('link');
    applyLogoAttributes(doc, logos, patches);
    link?.setAttribute('href', '/favicon-unread.ico');
    applyLogoAttributes(doc, logos, patches);
    expect(link?.getAttribute('href')).toBe('https://cdn.test/fav.png');
    patches.restore();
    expect(link?.getAttribute('href')).toBe('/favicon-unread.ico');
  });

  it('never points a stylesheet link, script or anchor at the asset', () => {
    const doc = page('<link rel="preload" href="/app.css"><link rel="stylesheet icon" href="/x.css">');
    doc.body.innerHTML = '<a href="/home">x</a><area href="/y"><img src="/z.png">';
    const before = doc.documentElement.outerHTML;
    applyLogoAttributes(doc, [logo('link-icon', 'https://evil.test/x.css', 'link, a, area, img')], new AttributePatches());
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it('leaves the page alone for hostile sources and selectors', () => {
    const doc = page('<link rel="icon" href="/favicon.ico">');
    const before = doc.documentElement.outerHTML;
    const patches = new AttributePatches();
    applyLogoAttributes(doc, [logo('link-icon', 'javascript:alert(1)', 'link[rel="icon"]')], patches);
    applyLogoAttributes(doc, [logo('link-icon', 'data:text/html,<script>alert(1)</script>', 'link[rel="icon"]')], patches);
    applyLogoAttributes(doc, [logo('link-icon', '/fav.png', 'link[rel="icon"]{}')], patches);
    applyLogoAttributes(doc, [logo('link-icon', '/fav.png', 'link:has(')], patches);
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it('sets alt on img slots only, as text, and restores it', () => {
    const doc = page('');
    doc.body.innerHTML = '<img class="logo" src="/l.png" alt="Acme"><div class="logo"></div>';
    const patches = new AttributePatches();
    const alt = '"><script>alert(1)</script>';
    applyLogoAttributes(doc, [logo('img', '/new.png', '.logo', alt)], patches);
    expect(doc.querySelector('img')?.getAttribute('alt')).toBe(alt);
    expect(doc.querySelector('img')?.getAttribute('src')).toBe('/l.png');
    expect(doc.querySelector('div')?.hasAttribute('alt')).toBe(false);
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    patches.restore();
    expect(doc.querySelector('img')?.getAttribute('alt')).toBe('Acme');
  });

  it.each(['img[alt="logo"]', '#logo img[alt="Debian"]', 'img[alt^="Deb" i]', '#logo:has(img[alt="Debian"]) img'])(
    'never un-matches a slot selector that depends on alt (%s): names the image through aria-label',
    (selector) => {
      const doc = page('');
      doc.body.innerHTML = '<div id="logo"><img src="/l.png" alt="Debian"></div>';
      if (selector === 'img[alt="logo"]') doc.querySelector('img')?.setAttribute('alt', 'logo');
      const before = doc.documentElement.outerHTML;
      const patches = new AttributePatches();
      const logos = [logo('img', '/new.png', selector, 'Tenant')];
      applyLogoAttributes(doc, logos, patches);
      const image = doc.querySelector('img');
      expect(image?.matches(selector)).toBe(true);
      expect(image?.getAttribute('aria-label')).toBe('Tenant');
      // Re-asserting does not flip alt back and forth.
      const writes: string[] = [];
      new MutationObserver((records) => writes.push(...records.map((record) => record.attributeName ?? ''))).observe(doc, {
        attributes: true,
        subtree: true,
      });
      applyLogoAttributes(doc, logos, patches);
      patches.restore();
      expect(doc.documentElement.outerHTML).toBe(before);
      return Promise.resolve().then(() => expect(writes).toEqual(['aria-label']));
    },
  );

  it('falls back to no name at all when both alt and aria-label are what the selector matches on', () => {
    const doc = page('');
    doc.body.innerHTML = '<img src="/l.png" alt="Acme" aria-label="Acme">';
    const before = doc.documentElement.outerHTML;
    const patches = new AttributePatches();
    applyLogoAttributes(doc, [logo('img', '/new.png', 'img[alt="Acme"][aria-label="Acme"]', 'Tenant')], patches);
    expect(doc.documentElement.outerHTML).toBe(before);
    patches.restore();
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it('does not undo a value the host wrote after us', () => {
    const doc = page('<link rel="icon" href="/favicon.ico">');
    const patches = new AttributePatches();
    applyLogoAttributes(doc, [logo('link-icon', '/fav.png', 'link[rel="icon"]')], patches);
    doc.querySelector('link')?.setAttribute('href', '/host-new.ico');
    patches.restore();
    expect(doc.querySelector('link')?.getAttribute('href')).toBe('/host-new.ico');
  });
});
