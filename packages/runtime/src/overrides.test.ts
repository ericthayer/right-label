import { describe, expect, it } from 'vitest';
import { absolutizeUrls, buildOverrides, cssString, type RuleLike, type SheetLike, type StyleLike } from './overrides.js';

const literals = { '#2563eb': '#e11d48' };
const options = { baseUrl: 'https://app.test/page/' };

function style(declarations: Record<string, string>): StyleLike {
  const names = Object.keys(declarations);
  const parts = (name: string): string[] => (declarations[name] ?? '').split(/\s*!(?=important$)/);
  return {
    length: names.length,
    item: (index) => names[index] ?? '',
    getPropertyValue: (name) => parts(name)[0] ?? '',
    getPropertyPriority: (name) => parts(name)[1] ?? '',
  };
}

function tagged(kind: string, fields: RuleLike): RuleLike {
  return { ...fields, [Symbol.toStringTag]: kind } as RuleLike;
}

function rule(selectorText: string, declarations: Record<string, string>, cssRules?: RuleLike[]): RuleLike {
  return tagged('CSSStyleRule', { selectorText, style: style(declarations), ...(cssRules ? { cssRules } : {}) });
}

function group(kind: string, fields: RuleLike, cssRules: RuleLike[]): RuleLike {
  return tagged(kind, { ...fields, cssRules });
}

function sheet(cssRules: RuleLike[], extra: Partial<SheetLike> = {}): SheetLike {
  return { cssRules, ...extra };
}

describe('buildOverrides', () => {
  it('re-emits only the rewritten colour declarations under the same selector', () => {
    const css = buildOverrides(
      [sheet([rule('.btn', { 'background-color': 'rgb(37, 99, 235)', color: 'rgb(255, 255, 255)', 'font-family': 'Inter', padding: '4px' })])],
      literals,
      options,
    );
    expect(css).toBe('.btn{background-color:#e11d48;}');
  });

  it('never emits a property outside COLOR_PROPERTIES, even when its value is a mapped colour', () => {
    const css = buildOverrides(
      [sheet([rule('.x', { 'scrollbar-color': '#2563eb', '--brand': '#2563eb', 'font-family': '#2563eb', content: '"#2563eb"' })])],
      literals,
      options,
    );
    expect(css).toBe('');
  });

  it('rewrites logical border, column-rule and text-fill colours', () => {
    const declarations = {
      'border-block-color': '#2563eb',
      'border-inline-color': '#2563eb',
      'border-block-start-color': '#2563eb',
      'border-block-end-color': '#2563eb',
      'border-inline-start-color': '#2563eb',
      'border-inline-end-color': '#2563eb',
      'column-rule-color': '#2563eb',
      '-webkit-text-fill-color': '#2563eb',
    };
    const css = buildOverrides([sheet([rule('.x', declarations)])], literals, options);
    expect(css).toBe(`.x{${Object.keys(declarations).map((name) => `${name}:#e11d48;`).join('')}}`);
  });

  it('uses !important only where the host did', () => {
    const css = buildOverrides(
      [sheet([rule('.a', { color: '#2563eb !important', fill: '#2563eb' })])],
      literals,
      options,
    );
    expect(css).toBe('.a{color:#e11d48!important;fill:#e11d48;}');
  });

  it('keeps nested @media/@supports/@container conditions and import media', () => {
    const inner = rule('.card', { 'border-top-color': '#2563eb' });
    const nested = group('CSSMediaRule', { media: { mediaText: '(min-width: 600px)' } }, [
      group('CSSSupportsRule', { conditionText: '(display: grid)' }, [
        group('CSSContainerRule', { conditionText: 'side (min-width: 20em)' }, [inner]),
      ]),
    ]);
    const imported = tagged('CSSImportRule', {
      media: { mediaText: 'print' },
      styleSheet: sheet([rule('a', { color: '#2563eb' })]),
    });
    expect(buildOverrides([sheet([imported, nested])], literals, options)).toBe(
      [
        '@media print{a{color:#e11d48;}}',
        '@media (min-width: 600px){@supports (display: grid){@container side (min-width: 20em){.card{border-top-color:#e11d48;}}}}',
      ].join('\n'),
    );
  });

  it('wraps rules of a sheet-level media attribute', () => {
    const css = buildOverrides(
      [sheet([rule('a', { color: '#2563eb' })], { media: { mediaText: 'screen and (min-width: 1px)' } })],
      literals,
      options,
    );
    expect(css).toBe('@media screen and (min-width: 1px){a{color:#e11d48;}}');
  });

  it('re-enters named layers, emits anonymous layers unlayered, keeps @scope', () => {
    const css = buildOverrides(
      [
        sheet([
          group('CSSLayerBlockRule', { name: 'base' }, [rule('a', { color: '#2563eb' })]),
          group('CSSLayerBlockRule', { name: '' }, [rule('b', { color: '#2563eb' })]),
          tagged('CSSImportRule', { layerName: 'vendor', styleSheet: sheet([rule('c', { color: '#2563eb' })]) }),
          group('CSSScopeRule', { start: '.card', end: '.slot' }, [rule('img', { 'outline-color': '#2563eb' })]),
        ]),
      ],
      literals,
      options,
    );
    expect(css.split('\n')).toEqual([
      '@layer base{a{color:#e11d48;}}',
      'b{color:#e11d48;}',
      '@layer vendor{c{color:#e11d48;}}',
      '@scope (.card) to (.slot){img{outline-color:#e11d48;}}',
    ]);
  });

  it('keeps CSS nesting by nesting the override', () => {
    const css = buildOverrides(
      [sheet([rule('.nav', { color: '#2563eb' }, [rule('&:hover', { color: '#2563eb' }), tagged('CSSNestedDeclarations', { style: style({ fill: '#2563eb' }) })])])],
      literals,
      options,
    );
    expect(css.split('\n')).toEqual(['.nav{color:#e11d48;}', '.nav{&:hover{color:#e11d48;}}', '.nav{&{fill:#e11d48;}}']);
  });

  it('re-emits later declarations of a rewritten property so cascade order survives', () => {
    const css = buildOverrides(
      [
        sheet([
          rule('.early', { 'background-color': 'red' }),
          rule('.btn', { 'background-color': '#2563eb' }),
          rule('.btn-danger', { 'background-color': 'rgb(220, 38, 38)', color: 'white' }),
          rule('.btn-ghost', { 'background-color': 'var(--ghost) !important' }),
        ]),
      ],
      literals,
      options,
    );
    expect(css.split('\n')).toEqual([
      '.btn{background-color:#e11d48;}',
      '.btn-danger{background-color:rgb(220, 38, 38);}',
    ]);
  });

  it('re-emits per priority: an !important declaration never competes with a normal one on order', () => {
    const css = buildOverrides(
      [
        sheet([
          rule('.a', { color: '#2563eb !important', fill: '#2563eb' }),
          rule('.b', { color: 'red', fill: 'red !important' }),
          rule('.c', { color: 'blue !important', fill: 'blue' }),
        ]),
      ],
      literals,
      options,
    );
    expect(css.split('\n')).toEqual(['.a{color:#e11d48!important;fill:#e11d48;}', '.c{color:blue!important;fill:blue;}']);
  });

  it('skips keyframes, disabled sheets, the excluded sheet and declarations pending var() substitution', () => {
    const own = sheet([rule('.own', { color: '#2563eb' })]);
    const css = buildOverrides(
      [
        own,
        sheet([rule('.off', { color: '#2563eb' })], { disabled: true }),
        sheet([
          group('CSSKeyframesRule', { name: 'pulse' }, [tagged('CSSKeyframeRule', { style: style({ color: '#2563eb' }) })]),
          rule('.pending', { 'background-color': '' }),
        ]),
      ],
      literals,
      { ...options, skip: (candidate) => candidate === own },
    );
    expect(css).toBe('');
  });

  it('skips unreadable sheets unless a fetched copy is supplied', () => {
    const locked: SheetLike = {
      href: 'https://cdn.test/css/app.css',
      get cssRules(): never {
        throw new DOMException('cross-origin', 'SecurityError');
      },
    };
    expect(buildOverrides([locked], literals, options)).toBe('');
    const copy = sheet([rule('.hero', { 'background-image': 'linear-gradient(#2563eb, #2563eb), url("../img/a.png")' })]);
    expect(buildOverrides([locked], literals, { ...options, fallback: (href) => (href === locked.href ? copy : null) })).toBe(
      '.hero{background-image:linear-gradient(#e11d48, #e11d48), url("https://cdn.test/img/a.png");}',
    );
  });

  it('survives a rule that throws and walks each sheet once', () => {
    const bad = Object.defineProperty(tagged('CSSStyleRule', { selectorText: '.bad' }), 'style', {
      get(): never {
        throw new Error('boom');
      },
    });
    const shared = sheet([bad, rule('.ok', { color: '#2563eb' })]);
    expect(buildOverrides([shared, shared], literals, options)).toBe('.ok{color:#e11d48;}');
  });

  it('emits nothing for an empty colour table', () => {
    expect(buildOverrides([sheet([rule('.a', { color: '#2563eb' })])], {}, options)).toBe('');
  });
});

describe('absolutizeUrls', () => {
  it('resolves relative urls and leaves fragments and data urls alone', () => {
    expect(absolutizeUrls('url(a.png), url("/b.png")', 'https://x.test/css/s.css')).toBe(
      'url("https://x.test/css/a.png"), url("https://x.test/b.png")',
    );
    expect(absolutizeUrls('url(#grad)', 'https://x.test/')).toBe('url(#grad)');
    expect(absolutizeUrls('url("data:image/png;base64,AAAA")', 'https://x.test/')).toBe('url("data:image/png;base64,AAAA")');
  });
});

describe('cssString', () => {
  it('escapes quotes, backslashes and control characters', () => {
    expect(cssString('a"b\\c\nd')).toBe('"a\\22 b\\5c c\\a d"');
  });
});

describe('buildOverrides: status rules', () => {
  it('leaves a literal inside a status rule alone while theming the same literal elsewhere (Fomantic .positive / .green)', () => {
    const css = buildOverrides(
      [
        sheet([
          rule('.ui.green.button', { 'background-color': '#2563eb' }),
          rule('.ui.positive.button', { 'background-color': '#2563eb' }),
          rule('.btn-outline-danger:hover', { 'border-color': '#2563eb' }),
          rule('[aria-invalid="true"]', { color: '#2563eb' }),
        ]),
      ],
      literals,
      options,
    );
    expect(css).toBe('.ui.green.button{background-color:#e11d48;}\n.ui.positive.button{background-color:#2563eb;}');
  });

  it('treats rules nested under a status rule as status', () => {
    const css = buildOverrides(
      [sheet([rule('.alert-danger', { color: '#2563eb' }, [rule('& .alert-link', { color: '#2563eb' })]), rule('.alert-primary', { color: '#2563eb' })])],
      literals,
      options,
    );
    expect(css).toBe('.alert-primary{color:#e11d48;}');
  });
});
