import { compileTheme, type ThemeSpec, type TokenMap } from '@right-label/core';
import { logoRules } from '@right-label/runtime/logo';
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
    expect(html).toContain(`img.logo{background-image:url("${LOGO}")!important`);
    expect(html.endsWith('</style>')).toBe(true);
    const head = parse(html);
    expect(head.children).toHaveLength(1);
    expect((head.firstElementChild as HTMLStyleElement).nonce || head.firstElementChild?.getAttribute('nonce')).toBe('r4nd0m+/Base64==');
  });

  it('emits exactly the logo rules the runtime emits, so the handover cannot move a logo', () => {
    const tenant = spec({}, { header: { src: LOGO } });
    const runtime = logoRules(compileTheme(tenant, MAP).logos, 'https://app.example.com/');
    expect(renderThemeCss(tenant, MAP)).toBe(`${runtime}\n`);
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

  it('resolves relative logo sources against baseUrl, or the site root without one', () => {
    const tenant = spec({}, { header: { src: 'assets/logo.svg' } });
    expect(renderThemeCss(tenant, MAP)).toContain('url("/assets/logo.svg")');
    expect(renderThemeCss(tenant, MAP, { baseUrl: 'https://app.example.com/t/acme/' })).toContain(
      'url("https://app.example.com/t/acme/assets/logo.svg")',
    );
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

  it('drops the hostile primary colour instead of echoing it', () => {
    const html = renderThemeHead(hostileSpec, MAP);
    expect(html).not.toContain('--primary');
    expect(html).not.toContain('red;}');
    expect(html.split('\n').filter((line) => line.includes('alert'))).toEqual([expect.stringMatching(/^img\.logo\{background-image:url\("data:/)]);
  });
});
