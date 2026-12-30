import { compileTheme, type ThemeSpec, type TokenMap } from '@right-label/core';
import { logoCss } from '@right-label/runtime/logo';
import { describe, expect, it } from 'vitest';
import { renderThemeCss, renderThemeHead } from './head.js';

const MAP: TokenMap = {
  version: 1,
  pinned: true,
  roles: {
    primary: {
      source: '#2563eb',
      variables: [
        { name: '--primary', scope: ':root', value: '#2563eb' },
        { name: '--brand-hsl', scope: '.dark', value: '221 83% 53%' },
      ],
      literals: ['#1d4ed8'],
    },
  },
  logoSlots: [
    { kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32 },
    { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32 },
  ],
};
const LOGO = 'https://cdn.example.com/tenant/logo.svg';
const spec = (colors: ThemeSpec['colors'], logos: ThemeSpec['logos'] = {}): ThemeSpec => ({ version: 1, name: 'Tenant', colors, logos });

/** Parses markup the way a browser parses <head>. */
function parse(markup: string): HTMLHeadElement {
  const head = document.createElement('head');
  head.innerHTML = markup;
  return head;
}

describe('renderThemeHead', () => {
  it('renders tier 1 as !important custom properties and the logo CSS in one marked style', () => {
    const html = renderThemeHead(spec({ primary: '#e11d48' }, { header: { src: LOGO } }), MAP, { nonce: 'r4nd0m+/Base64==' });
    expect(html.startsWith('<style data-right-label-ssr nonce="r4nd0m+/Base64==">\n:root {\n  --primary: #e11d48 !important;\n}')).toBe(true);
    expect(html).toMatch(/\.dark \{\n {2}--brand-hsl: [\d.]+ [\d.]+% [\d.]+% !important;\n\}/);
    expect(html).toContain(`:where(header,[role="banner"]) :is(img.logo){background-image:url("${LOGO}")!important`);
    expect(html.endsWith('</style>')).toBe(true);
    const head = parse(html);
    expect(head.children).toHaveLength(1);
    expect((head.firstElementChild as HTMLStyleElement).nonce || head.firstElementChild?.getAttribute('nonce')).toBe('r4nd0m+/Base64==');
  });

  /** A page with the header logo and look-alikes outside the header, as the runtime sees it. */
  function pageWithLookAlikes(): Document {
    const page = document.implementation.createHTMLDocument('host');
    page.body.innerHTML = [
      '<header><a href="/"><img class="logo" src="/acme.svg" alt="Acme"></a></header>',
      '<aside><img class="logo" src="/sponsor.svg" alt="Sponsor"></aside>',
      '<footer><img class="logo" src="/partner.svg" alt="Partner"></footer>',
    ].join('');
    return page;
  }

  it('emits exactly the logo CSS the runtime emits on the real page, look-alikes included', () => {
    const tenant = spec({}, { header: { src: LOGO } });
    const map: TokenMap = { ...MAP, logoSlots: MAP.logoSlots.map((slot) => (slot.kind === 'header' ? { ...slot, matches: 1 } : slot)) };
    const page = pageWithLookAlikes();
    const runtime = logoCss(compileTheme(tenant, map).logos, page);
    expect(runtime).toContain(':where(header,[role="banner"]) :is(img.logo)');
    expect(renderThemeCss(tenant, map, { baseUrl: 'https://app.example.com/' })).toBe(`${runtime}\n`);
  });

  it('never paints a header logo outside header landmarks, even with no header on the page', () => {
    const css = renderThemeCss(spec({}, { header: { src: LOGO } }), MAP);
    const page = pageWithLookAlikes();
    const rule = css.split('{')[0] ?? '';
    const painted = Array.from(page.querySelectorAll(rule)).map((element) => element.getAttribute('alt'));
    expect(painted).toEqual(['Acme']);
    expect(css).not.toMatch(/(^|\n)img\.logo\{/);
  });

  it('leaves tier 2 (hard-coded literals) and favicon attributes to the runtime', () => {
    const css = renderThemeCss(spec({ primary: '#e11d48' }, { favicon: { src: LOGO } }), MAP);
    expect(css).not.toContain('#1d4ed8');
    expect(css).not.toContain('link[rel');
  });

  it('returns nothing when there is nothing to override or the input is malformed', () => {
    expect(renderThemeHead(spec({}), MAP)).toBe('');
    expect(renderThemeHead(spec({ accent: '#e11d48' }), MAP)).toBe('');
    expect(renderThemeHead(null, MAP)).toBe('');
    expect(renderThemeHead(spec({ primary: '#e11d48' }), { ...MAP, version: 2 })).toBe('');
    expect(renderThemeHead({ version: 1, name: 'x', colors: { primary: 5 }, logos: {} }, MAP)).toBe('');
  });

  it('resolves relative logo sources against baseUrl, and leaves them to the runtime without one', () => {
    const tenant = spec({ primary: '#e11d48' }, { header: { src: 'assets/logo.svg' } });
    const without = renderThemeCss(tenant, MAP);
    expect(without).toContain('--primary: #e11d48 !important');
    expect(without).not.toContain('logo.svg');
    expect(renderThemeCss(spec({}, { header: { src: '//cdn.example.com/logo.svg' } }), MAP)).toBe('');
    expect(renderThemeCss(tenant, MAP, { baseUrl: 'https://app.example.com/t/acme/' })).toContain(
      'url("https://app.example.com/t/acme/assets/logo.svg")',
    );
  });

  it('takes no contrast options: the first paint compiles exactly as the runtime does', () => {
    const tenant = spec({ primary: '#e11d48' });
    const loose = { minContrast: 1, contrastMode: 'warn' } as unknown as Parameters<typeof renderThemeCss>[2];
    expect(renderThemeCss(tenant, MAP, loose)).toBe(renderThemeCss(tenant, MAP));
    expect(renderThemeCss(tenant, MAP)).toBe(`${compileTheme(tenant, MAP, { important: true }).css.trimEnd()}\n`);
  });

  it.each(['"><script>alert(1)</script>', 'a b', '', 'x'.repeat(300), "abc'"])('rejects the nonce %j', (nonce) => {
    expect(() => renderThemeHead(spec({ primary: '#e11d48' }), MAP, { nonce })).toThrow(TypeError);
  });
});

describe('renderThemeHead: injection', () => {
  const hostileSpec: unknown = {
    version: 1,
    name: '</style><script>alert(1)</script>',
    colors: { primary: 'red;}</style><script>alert(1)</script>', secondary: '#fff</style>' },
    logos: {
      header: { src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"></style><script>alert(1)</script><!--' },
      favicon: { src: 'javascript:alert(1)' },
    },
  };
  const hostileMap: unknown = {
    ...MAP,
    roles: {
      primary: {
        source: '#2563eb',
        variables: [
          { name: '--x;}</style><script>alert(1)</script>', scope: ':root', value: '#2563eb' },
          { name: '--ok', scope: '</style><script>alert(1)</script>', value: '#2563eb' },
          { name: '--ok', scope: ':root', value: '#2563eb</style>' },
        ],
        literals: [],
      },
    },
    logoSlots: [
      { kind: 'header', selector: 'img.logo</style><script>alert(1)</script>', technique: 'img', width: 1, height: 1 },
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 1, height: 1 },
    ],
  };

  it('cannot close the style element or add markup', () => {
    const html = renderThemeHead(hostileSpec, hostileMap);
    expect(html.match(/<\/style/gi)).toHaveLength(1);
    expect(html).not.toMatch(/<script|<!--|<svg/i);
    const head = parse(html);
    expect(head.children).toHaveLength(1);
    expect(head.querySelector('script')).toBeNull();
    // The data: logo survives, escaped: `\3c ` is `<` to the CSS parser.
    expect(html).toContain('url("data:image/svg+xml,\\3c svg');
  });

  it('renders no logo whose source is outside the logo policy', () => {
    for (const src of ['javascript:alert(1)', 'http://evil.example/x.png', '//evil.example/x.png', 'data:text/html,<b>x</b>', 'vbscript:x']) {
      expect(renderThemeCss(spec({}, { header: { src } }), MAP)).toBe('');
    }
  });

  it('keeps quotes, parens and markup in an https source inside one CSS string', () => {
    const css = renderThemeCss(spec({}, { header: { src: 'https://cdn.example.com/a"b)c</style><script>x</script>.png' } }), MAP);
    expect(css).not.toMatch(/<\/style|<script/i);
    const url = /url\("([^"]*)"\)!important/.exec(css)?.[1];
    expect(url).toBe('https://cdn.example.com/a%22b)c%3C/style%3E%3Cscript%3Ex%3C/script%3E.png');
  });

  it('drops the hostile primary color instead of echoing it', () => {
    const html = renderThemeHead(hostileSpec, MAP);
    expect(html).not.toContain('--primary');
    expect(html).not.toContain('red;}');
    expect(html.split('\n').filter((line) => line.includes('alert'))).toEqual([expect.stringMatching(/^:where\(header,\[role="banner"\]\) :is\(img\.logo\)\{background-image:url\("data:/)]);
  });
});

describe('renderThemeHead as a String.replace replacement', () => {
  it('expands no `$` pattern, and the logo URL still decodes to the same text', () => {
    const src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Ctitle%3E$`$'$&$$$1$%3C/title%3E%3C/svg%3E".replaceAll(' ', '%20');
    const head = renderThemeHead(spec({ primary: '#e11d48' }, { header: { src } }), MAP);
    expect(head).toContain('data:image/svg+xml');
    const page = '<head><style>SECRET</style></head><body>BODY</body>';
    expect(page.replace('</head>', `${head}</head>`)).toBe(page.replace('</head>', () => `${head}</head>`));
    const raw = head.replaceAll('\\24 ', '$');
    expect(raw).toContain("$`$");
    expect(raw).toContain('$&$$$1$');
  });
});
