import { compileTheme, type LogoReplacement, type LogoSlot, type ThemeSpec, type TokenMap } from '@right-label/core';
import { describe, expect, it } from 'vitest';
import { AttributePatches, applyLogoAttributes, guardLogos, logoCss, safeLogoUrl, serverLogoRules } from './logo.js';

const BASE = 'https://app.test/dash/';

/** An empty document whose base URL is BASE: what relative logo URLs resolve against. */
function baseDoc(): Document {
  const doc = document.implementation.createHTMLDocument('t');
  doc.head.innerHTML = `<base href="${BASE}">`;
  return doc;
}

function slot(technique: LogoSlot['technique'], selector = '.logo', kind: LogoSlot['kind'] = 'header'): LogoSlot {
  return { kind, selector, technique, width: 120, height: 32 };
}

function logo(technique: LogoSlot['technique'], src: string, selector?: string, alt?: string): LogoReplacement {
  return { slot: slot(technique, selector), asset: alt === undefined ? { src } : { src, alt } };
}

describe('safeLogoUrl', () => {
  it('accepts https, loopback http, same-origin relative and image data URLs', () => {
    expect(safeLogoUrl('https://cdn.test/a.png', BASE)).toBe('https://cdn.test/a.png');
    expect(safeLogoUrl('http://localhost:3000/a.png', BASE)).toBe('http://localhost:3000/a.png');
    expect(safeLogoUrl('../img/logo.svg?v=2', BASE)).toBe('https://app.test/img/logo.svg?v=2');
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
    'http://cdn.test/a.png',
    '//evil.test/a.png',
    '/\\evil.test/a.png',
    'https://user:pw@cdn.test/a.png',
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
  it('paints the logo over an img, keeping the host image as its content so its size is never touched', () => {
    const css = logoCss([logo('img', 'https://cdn.test/a.png')], baseDoc());
    expect(css).toBe(
      '.logo{background-image:url("https://cdn.test/a.png")!important;background-size:contain!important;' +
        'background-repeat:no-repeat!important;background-position:center!important;' +
        'background-origin:content-box!important;object-position:-99999px 0!important}',
    );
    // Regression (corpus: Shoelace, Element Plus): no replaced content and no measured size or ratio.
    // naturalWidth/Height round a viewBox-only SVG's fractional size (516x154 -> 300x90), so any
    // size rebuilt from them moves the box; keeping the host image as the content cannot.
    expect(css).not.toMatch(/content:|contain:|intrinsic|aspect-ratio|(^|[;{])(width|height):/);
  });

  it('paints background-image and inline-svg slots, hiding the svg children', () => {
    const background =
      'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';
    expect(logoCss([logo('background-image', '/a.png', '.brand')], baseDoc())).toBe(
      `.brand{background-image:url("https://app.test/a.png")!important;${background}}`,
    );
    expect(logoCss([logo('inline-svg', '/a.svg', 'header svg')], baseDoc())).toBe(
      `header svg{background-image:url("https://app.test/a.svg")!important;${background}}\nheader svg>*{opacity:0!important}`,
    );
  });

  it('paints a text wordmark in its content box, hiding its text, underline and children, never its colour', () => {
    const background =
      'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';
    expect(logoCss([logo('text', '/a.svg', 'a.brand')], baseDoc())).toBe(
      `a.brand{background-image:url("https://app.test/a.svg")!important;${background};background-origin:content-box!important;` +
        '-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important}\na.brand>*{opacity:0!important}',
    );
    expect(logoCss([logo('text', '/a.svg', 'a.brand')], baseDoc())).not.toMatch(/[{;]color:/);
  });

  it('emits no CSS for favicons, unsafe sources or unsafe selectors', () => {
    expect(logoCss([logo('link-icon', '/a.png', 'link[rel="icon"]')], baseDoc())).toBe('');
    expect(logoCss([logo('img', 'javascript:alert(1)')], baseDoc())).toBe('');
    expect(logoCss([logo('img', 'data:text/html,<script>1</script>')], baseDoc())).toBe('');
    expect(logoCss([logo('img', '/a.png', '.logo{} body{display:none} x')], baseDoc())).toBe('');
    expect(logoCss([logo('img', '/a.png', '.a /* ')], baseDoc())).toBe('');
  });

  it('cannot be broken out of through the URL', () => {
    // With whitespace or backslashes an http(s) source is outside the policy and paints nothing.
    expect(logoCss([logo('background-image', 'https://x.test/a.png");} body{display:none} .x{content:url("')], baseDoc())).toBe('');
    expect(logoCss([logo('background-image', 'https://x.test/\\"); background: red; (')], baseDoc())).toBe('');
    const hostile = [
      'https://x.test/a.png");}body{display:none}.x{content:url("',
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>\\");}*{color:red}',
      "data:image/svg+xml,');}*{color:red}/*\\",
    ];
    for (const src of hostile) {
      const css = logoCss([logo('background-image', src)], baseDoc());
      const background =
        'background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important';
      const match = /^\.logo\{background-image:url\("(.*)"\)!important;(.*)\}$/s.exec(css);
      expect(match?.[2]).toBe(background);
      // Inside the string every quote, backslash and newline is a hex escape.
      expect(match?.[1]).toMatch(/^(?:[^"\\\n]|\\[0-9a-f]+ )*$/);
    }
  });
});

describe('logo policy, end to end', () => {
  const MAP: TokenMap = {
    version: 1,
    pinned: true,
    roles: {},
    logoSlots: [slot('img', 'img.logo'), slot('link-icon', 'link[rel="icon"]', 'favicon')],
  };

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'http://evil.test/track.png',
    '//evil.test/a.png',
    'data:text/html,<script>alert(1)</script>',
    'data:image/svg+xml\n,<svg/>',
    'https://x.test/a.png");}body{display:none}',
  ])('a spec logo of %j paints nothing and leaves the favicon alone', (src) => {
    const doc = baseDoc();
    doc.body.innerHTML = '<header><img class="logo" src="/own.png" alt="Own"></header>';
    doc.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/favicon.ico">');
    const spec: ThemeSpec = { version: 1, name: 't', colors: {}, logos: { header: { src }, favicon: { src } } };
    const { logos } = compileTheme(spec, MAP);
    const css = logoCss(logos, doc);
    applyLogoAttributes(doc, logos, new AttributePatches());
    if (src.startsWith('https://x.test/')) {
      // In policy: painted, but only as one escaped CSS string.
      expect(css).toContain('url("https://x.test/a.png%22);%7Dbody%7Bdisplay:none%7D")');
      return;
    }
    expect(css).toBe('');
    expect(doc.querySelector('link')?.getAttribute('href')).toBe('/favicon.ico');
  });
});

describe('guardLogos', () => {
  const LOOKALIKES = `<header><a href="/"><img class="logo" id="own" src="/l.png" alt="Acme"></a></header>
    <main><aside><nav><a href="https://sponsor.test/"><img class="logo" id="sponsor" src="/s.png"></a></nav></aside>
    <section><img class="logo" id="partner" src="/p.png"></section></main>
    <footer><img class="logo" id="footer" src="/f.png"></footer>`;

  function host(html = LOOKALIKES): Document {
    const doc = document.implementation.createHTMLDocument('t');
    doc.body.innerHTML = html;
    return doc;
  }
  function painted(doc: Document, logos: readonly LogoReplacement[]): string[] {
    return guardLogos(doc, logos).flatMap(({ slot }) => Array.from(doc.querySelectorAll(slot.selector), (e) => e.id));
  }

  function guarded(selector: string, kind: LogoSlot['kind'], matches?: number): LogoReplacement {
    const base = slot('img', selector, kind);
    return { slot: matches === undefined ? base : { ...base, matches }, asset: { src: '/new.png', alt: 'Tenant' } };
  }

  it('confines a header slot that matches inside a header landmark to header landmarks', () => {
    // A naive pinned selector without a recorded count: only the host's own logo is painted.
    expect(painted(host(), [guarded('img.logo', 'header')])).toEqual(['own']);
    const [scoped] = guardLogos(host(), [guarded('img.logo', 'header')]);
    expect(scoped?.slot.selector).toBe(':where(header,[role="banner"]) :is(img.logo)');
  });

  it('refuses a slot whose selector matches more elements than detect recorded', () => {
    expect(guardLogos(host(), [guarded('main img.logo', 'header', 1)])).toEqual([]);
    expect(guardLogos(host(), [guarded('img.logo', 'other', 1)])).toEqual([]);
    expect(painted(host(), [guarded('img.logo', 'other', 4)])).toEqual(['own', 'sponsor', 'partner', 'footer']);
    // Counted inside the landmark: another mark in the header itself is still too many.
    const twice = host(LOOKALIKES.replace('</header>', '<img class="logo" id="second"></header>'));
    expect(guardLogos(twice, [guarded('img.logo', 'header', 1)])).toEqual([]);
    expect(painted(host(), [guarded('img.logo', 'header', 1)])).toEqual(['own']);
  });

  it('leaves landmark-less hosts, unmatched slots and favicons as they are', () => {
    const plain = host('<table><tr><td><a href="/"><img class="logo" id="own"></a></td></tr></table>');
    const logos = [guarded('img.logo', 'header', 1), guarded('.missing', 'header', 1), logo('link-icon', '/f.png', 'link[rel="icon"]')];
    expect(guardLogos(plain, logos)).toEqual(logos);
  });

  it('drops unsafe and unparsable selectors', () => {
    expect(guardLogos(host(), [guarded('img.logo{}', 'header'), guarded('img:has(', 'header')])).toEqual([]);
  });

  describe('a header slot with a region (no header landmark on the page)', () => {
    const BAR = `<div class="topbar"><a href="/"><img class="logo" id="own" src="/l.png" alt="Acme"></a></div>
      <main><aside><a href="https://sponsor.test/"><img class="logo" id="sponsor" src="/s.png"></a></aside></main>
      <div class="foot"><img class="logo" id="footer" src="/f.png"></div>`;
    const inBar = (selector: string, matches?: number): LogoReplacement => {
      const base = guarded(selector, 'header', matches);
      return { slot: { ...base.slot, region: 'div.topbar' }, asset: base.asset };
    };

    it('is confined to the region, like a header slot to header landmarks', () => {
      expect(painted(host(BAR), [inBar('img.logo')])).toEqual(['own']);
      const [scoped] = guardLogos(host(BAR), [inBar('img.logo', 1)]);
      expect(scoped?.slot.selector).toBe(':where(div.topbar) :is(img.logo)');
      expect(scoped?.slot.region).toBe('div.topbar');
    });

    it('counts matches inside the region only, and refuses two there', () => {
      expect(painted(host(BAR), [inBar('img.logo', 1)])).toEqual(['own']);
      const twice = host(BAR.replace('</a></div>', '</a><img class="logo" id="second"></div>'));
      expect(guardLogos(twice, [inBar('img.logo', 1)])).toEqual([]);
    });

    it('falls back to the count check when the region is gone, and drops an unparsable region', () => {
      const gone = host(BAR.replace('topbar', 'other'));
      expect(guardLogos(gone, [inBar('img.logo', 1)])).toEqual([]);
      expect(painted(gone, [inBar('#own', 1)])).toEqual(['own']);
      const broken = { ...inBar('img.logo', 1), slot: { ...inBar('img.logo', 1).slot, region: 'div:has(' } };
      expect(guardLogos(host(BAR), [broken])).toEqual([]);
    });

    it('is confined to the region on the server too, and the CSS paints nothing else', () => {
      const css = serverLogoRules([inBar('img.logo', 1)], BASE);
      expect(css).toMatch(/^:where\(div\.topbar\) :is\(img\.logo\)\{background-image/);
      const doc = host(BAR);
      expect(Array.from(doc.querySelectorAll(':where(div.topbar) :is(img.logo)'), (e) => e.id)).toEqual(['own']);
      // A slot without a region keeps the landmark confinement on the server.
      expect(serverLogoRules([guarded('img.logo', 'header', 1)], BASE)).toMatch(/^:where\(header,\[role="banner"\]\) :is\(img\.logo\)\{/);
    });
  });

  it('logoCss and applyLogoAttributes paint only what the guard keeps', () => {
    const doc = host();
    const logos = [guarded('img.logo', 'header')];
    expect(logoCss(logos, doc)).toMatch(/^:where\(header,\[role="banner"\]\) :is\(img\.logo\)\{background-image/);
    expect(logoCss([guarded('img.logo', 'other', 1)], doc)).toBe('');
    applyLogoAttributes(doc, logos, new AttributePatches());
    expect(Array.from(doc.querySelectorAll('img'), (img) => img.getAttribute('alt'))).toEqual(['Tenant', null, null, null]);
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
      expect(logoCss([{ slot, asset: { src: 'https://cdn.test/fav.png' } }], baseDoc())).toBe('');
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
