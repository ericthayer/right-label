import { describe, expect, it } from 'vitest';
import type { RoleBinding } from '@right-label/core';
import { analyze, type AnalysisInput } from './analyze.js';
import { rule, sample } from './test-helpers.js';

const names = (binding: RoleBinding | undefined, key: 'variables' | 'foregroundVariables' = 'variables'): string[] =>
  (binding?.[key] ?? []).map((v) => `${v.name}@${v.scope}`);

const WHITE_PAGE = { background: 'rgb(255, 255, 255)', text: 'rgb(33, 37, 41)' };

/** A page body plus `n` buttons painted `background` with `text` labels. */
function buttons(background: string, text: string, n = 2): ReturnType<typeof sample>[] {
  return Array.from({ length: n }, () =>
    sample({ background, backgroundArea: 4000, text, textArea: 800, textBackground: background, interactive: true }),
  );
}

const bodySamples = [
  sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
  sample({ text: 'rgb(33, 37, 41)', textArea: 30_000, textBackground: 'rgb(255, 255, 255)' }),
];

describe('analyze: names only (no layout)', () => {
  const input: AnalysisInput = {
    rules: [
      rule(':root', {
        '--background': '0 0% 100%',
        '--foreground': '222.2 84% 4.9%',
        '--primary': '262.1 83.3% 57.8%',
        '--primary-foreground': '210 20% 98%',
        '--secondary': '220 14.3% 95.9%',
        '--accent': '172 66% 40%',
        '--destructive': '0 84.2% 60.2%',
        '--ring': '262.1 83.3% 57.8%',
        '--border': '220 13% 91%',
      }),
      rule('.dark', { '--background': '224 71.4% 4.1%', '--primary': '263.4 70% 50.4%' }),
      rule('.btn', { 'background-color': 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }),
    ],
    samples: [],
    page: { background: null, text: null },
  };
  const { roles, coverage } = analyze(input);

  it('finds all five roles from names, preferring the base scope', () => {
    expect(roles.primary?.source).toBe('#7c3aed');
    expect(roles.secondary?.source).toBe('#f3f4f6');
    expect(roles.accent?.source).toBe('#23a997');
    expect(roles.surface?.source).toBe('#ffffff');
    expect(roles.text?.source).toBe('#020817');
  });

  it('keeps every scope and the authored value', () => {
    expect(names(roles.primary)).toEqual(['--primary@:root', '--ring@:root', '--primary@.dark']);
    expect(roles.primary?.variables[0]).toEqual({ name: '--primary', scope: ':root', value: '262.1 83.3% 57.8%' });
    expect(names(roles.surface)).toEqual(['--background@:root', '--background@.dark']);
  });

  it('reads the foreground from the rule that pairs it, and binds its variable', () => {
    expect(roles.primary?.foreground).toBe('#f9fafb');
    expect(names(roles.primary, 'foregroundVariables')).toEqual(['--primary-foreground@:root']);
  });

  it('leaves status and utility variables unbound', () => {
    const bound = Object.values(roles).flatMap((binding) => names(binding));
    expect(bound).not.toContain('--destructive@:root');
    expect(bound).not.toContain('--border@:root');
  });

  it('reports zero coverage without samples', () => {
    expect(coverage).toBe(0);
  });

  it('follows the active scope when the root computes the dark values', () => {
    const dark = analyze({
      ...input,
      readActiveValues: () => new Map([['--primary', '263.4 70% 50.4%'], ['--background', '224 71.4% 4.1%']]),
    });
    expect(dark.roles.primary?.source).toBe('#6d28d9');
    expect(dark.roles.surface?.source).toBe('#030712');
  });
});

describe('analyze: usage only (no variables)', () => {
  const rules = [
    rule('body', { color: '#333333', background: '#fdfdfd' }),
    rule('.button', { background: '#e67e22', color: '#ffffff', border: '1px solid #d35400' }),
    rule('.button:hover', { background: '#d35400' }),
    rule('.hero', { background: '#16a085', color: '#fff' }),
    rule('.tag', { background: '#1abc9c' }),
    rule('.error', { color: '#c0392b', border: '1px solid #e74c3c' }),
    rule('.rule', { 'border-top': '1px solid #dddddd', 'box-shadow': '0 1px 0 rgba(0,0,0,.05)' }),
    rule('#footer', { background: '#eeeeee', color: '#777' }),
  ];
  const samples = [
    sample({ background: 'rgb(253, 253, 253)', backgroundArea: 1_000_000 }),
    sample({ text: 'rgb(51, 51, 51)', textArea: 40_000, textBackground: 'rgb(253, 253, 253)' }),
    ...buttons('rgb(230, 126, 34)', 'rgb(255, 255, 255)', 3),
    sample({ text: 'rgb(230, 126, 34)', textArea: 1500, textBackground: 'rgb(253, 253, 253)', interactive: true }),
    sample({ background: 'rgb(22, 160, 133)', backgroundArea: 120_000, text: 'rgb(255, 255, 255)', textArea: 5000, textBackground: 'rgb(22, 160, 133)' }),
    ...buttons('rgb(22, 160, 133)', 'rgb(255, 255, 255)', 3),
    sample({ text: 'rgb(192, 57, 43)', textArea: 6000, textBackground: 'rgb(253, 253, 253)', border: 'rgb(231, 76, 60)', borderArea: 1500 }),
    sample({ background: 'rgb(238, 238, 238)', backgroundArea: 90_000 }),
  ];
  const { roles, coverage } = analyze({ rules, samples, page: { background: 'rgb(253, 253, 253)', text: 'rgb(51, 51, 51)' } });

  it('takes primary from the dominant chromatic colour on interactive elements', () => {
    expect(roles.primary?.source).toBe('#e67e22');
    expect(roles.primary?.variables).toEqual([]);
    expect(roles.primary?.foreground).toBe('#ffffff');
  });

  it('clusters the hover shade into the primary ramp and nothing else', () => {
    expect(roles.primary?.literals).toEqual(['#d35400', '#e67e22']);
  });

  it('gives the next distinct hue to secondary, with its own ramp', () => {
    expect(roles.secondary?.source).toBe('#16a085');
    expect(roles.secondary?.literals).toEqual(['#16a085', '#1abc9c']);
  });

  it('does not promote a status colour to accent', () => {
    expect(roles.accent).toBeUndefined();
  });

  it('takes surface and text from the page', () => {
    expect(roles.surface).toMatchObject({ source: '#fdfdfd', literals: ['#fdfdfd'], foreground: '#333333' });
    expect(roles.text).toMatchObject({ source: '#333333', literals: ['#333333'] });
  });

  it('never lets greys or other hues into a brand ramp', () => {
    const brand = [...(roles.primary?.literals ?? []), ...(roles.secondary?.literals ?? [])];
    for (const hex of ['#dddddd', '#eeeeee', '#777777', '#333333', '#ffffff', '#c0392b', '#e74c3c', '#0000000d']) {
      expect(brand).not.toContain(hex);
    }
  });

  it('reports the share of area it controls', () => {
    expect(coverage).toBeGreaterThan(0.8);
    expect(coverage).toBeLessThan(1);
  });
});

describe('analyze: Bootstrap-style variables and literals', () => {
  const rules = [
    rule(':root', {
      '--bs-blue': '#0d6efd',
      '--bs-red': '#dc3545',
      '--bs-primary': '#0d6efd',
      '--bs-secondary': '#6c757d',
      '--bs-danger': '#dc3545',
      '--bs-primary-rgb': '13, 110, 253',
      '--bs-danger-rgb': '220, 53, 69',
      '--bs-body-color': '#212529',
      '--bs-body-bg': '#fff',
      '--bs-link-color': '#0d6efd',
      '--bs-border-color': '#dee2e6',
    }),
    rule('.btn', { color: 'var(--bs-btn-color)', 'background-color': 'var(--bs-btn-bg)' }),
    rule('.btn-primary', { '--bs-btn-color': '#fff', '--bs-btn-bg': '#0d6efd', '--bs-btn-hover-bg': '#0b5ed7', '--bs-btn-hover-color': '#fff' }),
    rule('.btn-danger', { '--bs-btn-color': '#fff', '--bs-btn-bg': '#dc3545', '--bs-btn-hover-bg': '#bb2d3b' }),
    rule('.btn-light', { '--bs-btn-color': '#000', '--bs-btn-bg': '#f8f9fa' }),
    rule('.navbar', { 'background-color': '#0d6efd' }),
    rule('.btn-primary:focus', { 'box-shadow': '0 0 0 .25rem rgba(13, 110, 253, .5)' }),
    rule('.progress-bar', { 'background-image': 'linear-gradient(90deg, #0d6efd, #0a58ca)' }),
    rule('.alert-danger', { color: '#842029', 'background-color': '#f8d7da' }),
    rule('.text-muted', { color: '#6c757d' }),
    rule('.card', { 'background-color': '#fff', 'border-color': 'rgba(0, 0, 0, .125)' }),
  ];
  const samples = [
    ...bodySamples,
    ...buttons('rgb(13, 110, 253)', 'rgb(255, 255, 255)'),
    ...buttons('rgb(220, 53, 69)', 'rgb(255, 255, 255)', 1),
    ...buttons('rgb(108, 117, 125)', 'rgb(255, 255, 255)', 1),
  ];
  const { roles } = analyze({ rules, samples, page: WHITE_PAGE });

  it('binds primary by name and by colour, including channel triplets and scoped button variables', () => {
    expect(roles.primary?.source).toBe('#0d6efd');
    expect(names(roles.primary)).toEqual([
      '--bs-blue@:root',
      '--bs-primary@:root',
      '--bs-primary-rgb@:root',
      '--bs-link-color@:root',
      '--bs-btn-bg@.btn-primary',
      '--bs-btn-hover-bg@.btn-primary',
    ]);
    expect(roles.primary?.variables[2]?.value).toBe('13, 110, 253');
  });

  it('collects the literal ramp, alpha variants included', () => {
    expect(roles.primary?.literals).toEqual(['#0a58ca', '#0d6efd', '#0d6efd80']);
  });

  it('finds the button label colour and the variables that carry it', () => {
    expect(roles.primary?.foreground).toBe('#ffffff');
    expect(names(roles.primary, 'foregroundVariables')).toEqual(['--bs-btn-color@.btn-primary', '--bs-btn-hover-color@.btn-primary']);
  });

  it('keeps the danger red out of every role, even though a red button is on screen', () => {
    expect(roles.accent).toBeUndefined();
    const everything = Object.values(roles).flatMap((binding) => [...names(binding), ...names(binding, 'foregroundVariables'), ...binding.literals]);
    for (const item of ['--bs-red@:root', '--bs-danger@:root', '--bs-danger-rgb@:root', '--bs-btn-bg@.btn-danger', '--bs-btn-color@.btn-danger', '#842029', '#f8d7da']) {
      expect(everything).not.toContain(item);
    }
  });

  it('reports a grey secondary by name but binds nothing to it', () => {
    expect(roles.secondary).toMatchObject({ source: '#6c757d', literals: [], variables: [] });
  });

  it('binds neutral roles by name and exact colour, respecting the text/background side', () => {
    expect(names(roles.surface)).toEqual(['--bs-body-bg@:root']);
    expect(roles.surface?.literals).toEqual(['#ffffff']);
    expect(names(roles.text)).toEqual(['--bs-body-color@:root']);
  });
});

describe('analyze: restraint', () => {
  it('returns no roles for a page with nothing to go on', () => {
    expect(analyze({ rules: [], samples: [], page: { background: null, text: null } })).toEqual({
      roles: {},
      coverage: 0,
      colorVariables: 0,
      binding: { offHueNamed: [], cappedVariables: 0, cappedLiterals: 0 },
      nothingToTheme: { reason: 'neutral', colors: [] },
    });
  });

  it('does not invent a primary from stylesheet literals nobody renders', () => {
    const { roles } = analyze({ rules: [rule('.promo', { background: '#ff00aa' })], samples: bodySamples, page: WHITE_PAGE });
    expect(roles.primary).toBeUndefined();
    expect(roles.secondary).toBeUndefined();
    expect(roles.surface?.source).toBe('#ffffff');
  });

  it('does not make a grey button colour primary', () => {
    const { roles } = analyze({ rules: [], samples: [...bodySamples, ...buttons('rgb(108, 117, 125)', 'rgb(255, 255, 255)')], page: WHITE_PAGE });
    expect(roles.primary).toBeUndefined();
  });

  it('lets a named variable beat a louder unnamed colour', () => {
    const { roles } = analyze({
      rules: [rule(':root', { '--primary': '#111827' }), rule('.btn-blue', { 'background-color': '#2563eb' })],
      samples: [...bodySamples, ...buttons('rgb(17, 24, 39)', 'rgb(255, 255, 255)'), ...buttons('rgb(37, 99, 235)', 'rgb(255, 255, 255)', 3)],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#111827');
    expect(roles.primary?.literals).toEqual([]);
    expect(roles.secondary?.source).toBe('#2563eb');
  });

  it('does not re-declare aliases, but lets them name the role', () => {
    const { roles } = analyze({
      rules: [rule(':root', { '--blue-600': '#2563eb', '--primary': 'var(--blue-600)', '--color-primary': 'var(--primary)' })],
      samples: [],
      page: { background: null, text: null },
    });
    expect(roles.primary?.source).toBe('#2563eb');
    expect(names(roles.primary)).toEqual(['--blue-600@:root']);
  });

  it('assigns a colour between two brand ramps to the nearer one only', () => {
    const { roles } = analyze({
      rules: [
        rule(':root', { '--primary': 'oklch(0.6 0.2 250)', '--accent': 'oklch(0.6 0.2 268)' }),
        rule('.a', { color: 'oklch(0.5 0.2 262)' }),
        rule('.b', { color: 'oklch(0.5 0.2 254)' }),
      ],
      samples: [],
      page: { background: null, text: null },
    });
    expect(roles.accent?.literals).toHaveLength(1);
    expect(roles.primary?.literals).toHaveLength(1);
    expect(roles.accent?.literals[0]).not.toBe(roles.primary?.literals[0]);
  });
});

describe('analyze: status colours never join a brand role', () => {
  /** Shoelace: the danger scale is the red palette, reached through aliases; an orange secondary sits near it in hue. */
  const shoelace = (withDangerAliases: boolean): AnalysisInput => ({
    rules: [
      rule(':root', {
        '--sl-color-sky-600': '#0284c7',
        '--sl-color-red-600': '#dc2626',
        '--sl-color-red-700': '#b91c1c',
        '--sl-color-primary-600': 'var(--sl-color-sky-600)',
        '--secondary': '#cd491c',
        ...(withDangerAliases ? { '--sl-color-danger-600': 'var(--sl-color-red-600)', '--sl-color-danger-700': 'var(--sl-color-red-700)' } : {}),
      }),
      rule('.button--danger', { 'background-color': 'var(--sl-color-danger-600)' }),
    ],
    samples: [...bodySamples, ...buttons('rgb(2, 132, 199)', 'rgb(255, 255, 255)'), ...buttons('rgb(205, 73, 28)', 'rgb(255, 255, 255)')],
    page: WHITE_PAGE,
  });

  it('keeps a palette scale that danger aliases point at out of a nearby-hue role (Shoelace)', () => {
    const { roles } = analyze(shoelace(true));
    expect(roles.primary?.source).toBe('#0284c7');
    expect(roles.secondary?.source).toBe('#cd491c');
    expect(names(roles.secondary)).not.toContain('--sl-color-red-600@:root');
    expect(names(roles.secondary)).not.toContain('--sl-color-red-700@:root');
  });

  it('lets the same scale join by hue when nothing marks it as status (control)', () => {
    const { roles } = analyze(shoelace(false));
    expect(names(roles.secondary)).toContain('--sl-color-red-600@:root');
  });

  it('keeps a red brand red: the step the brand name points at stays, the danger-only step does not', () => {
    const { roles } = analyze({
      rules: [
        rule(':root', {
          '--red-600': '#dc2626',
          '--red-700': '#b91c1c',
          '--primary': 'var(--red-600)',
          '--danger': 'var(--red-600)',
          '--danger-hover': 'var(--red-700)',
        }),
        rule('.btn-danger', { 'background-color': '#dc2626' }),
      ],
      samples: [...bodySamples, ...buttons('rgb(220, 38, 38)', 'rgb(255, 255, 255)')],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#dc2626');
    expect(names(roles.primary)).toContain('--red-600@:root');
    expect(names(roles.primary)).not.toContain('--red-700@:root');
    expect(roles.primary?.literals).toContain('#dc2626');
  });

  it('never guesses an unnamed secondary from a status scale', () => {
    const input = (alias: boolean): AnalysisInput => ({
      rules: [
        rule(':root', { '--primary': '#2563eb', '--green-600': '#16a34a', ...(alias ? { '--fg-success': 'var(--green-600)' } : {}) }),
        rule('.tag', { 'background-color': 'var(--green-600)' }),
      ],
      samples: [...bodySamples, ...buttons('rgb(37, 99, 235)', 'rgb(255, 255, 255)', 3), ...buttons('rgb(22, 163, 74)', 'rgb(255, 255, 255)', 3)],
      page: WHITE_PAGE,
    });
    expect(analyze(input(false)).roles.secondary?.source).toBe('#16a34a');
    expect(analyze(input(true)).roles.secondary).toBeUndefined();
  });
});

describe('analyze: a grey primary that is also the text colour (shadcn)', () => {
  const rules = [
    rule(':root', {
      '--background': '#fff',
      '--foreground': '#000',
      '--primary': '#000',
      '--primary-foreground': '#fff',
      '--color-primary': 'var(--primary)',
    }),
    rule('.dark', { '--primary': '#e5e5e5', '--primary-foreground': '#171717' }),
    rule('.bg-primary', { 'background-color': 'var(--primary)' }),
    rule('.hover\\:bg-primary\\/90:hover', { 'background-color': 'color-mix(in oklab, var(--primary) 90%, transparent)' }),
    rule('.bg-brand', { background: 'var(--color-primary)' }),
    rule('.text-primary', { color: 'var(--primary)' }),
    rule('.text-primary-foreground', { color: 'var(--primary-foreground)' }),
  ];
  const page = { background: 'rgb(255, 255, 255)', text: 'rgb(0, 0, 0)' };
  const headings = [
    sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
    sample({ text: 'rgb(0, 0, 0)', textArea: 40_000, textBackground: 'rgb(255, 255, 255)' }),
    sample({ text: 'rgb(0, 0, 0)', textArea: 2_000, textBackground: 'rgb(255, 255, 255)', interactive: true }),
  ];

  it('re-declares the primary only on the rules that fill with it, keeping where the host declares it', () => {
    const { roles } = analyze({ rules, samples: headings, page });
    expect(roles.primary?.source).toBe('#000000');
    expect(roles.primary?.variables).toEqual([
      { name: '--primary', scope: '.bg-primary', value: '#000', hostScope: ':root' },
      { name: '--primary', scope: '.hover\\:bg-primary\\/90:hover', value: '#000', hostScope: ':root' },
      { name: '--color-primary', scope: '.bg-brand', value: '#000000', hostScope: ':root' },
    ]);
    expect(names(roles.primary, 'foregroundVariables')).toEqual([
      '--primary-foreground@.bg-primary',
      '--primary-foreground@.hover\\:bg-primary\\/90:hover',
      '--primary-foreground@.bg-brand',
    ]);
  });

  it('keeps document-wide bindings for a grey primary that mostly fills controls', () => {
    const fills = [...headings, ...buttons('rgb(0, 0, 0)', 'rgb(255, 255, 255)', 20)];
    const { roles } = analyze({ rules, samples: fills, page });
    expect(names(roles.primary)).toEqual(['--primary@:root', '--primary@.dark']);
  });
});

describe('analyze: a near-black primary whose ramp is also the text ramp (PrimeNG noir)', () => {
  const rules = [
    rule(':root', {
      '--p-surface-600': '#475569',
      '--p-surface-950': '#020617',
      '--p-primary-600': '#475569',
      '--p-primary-800': '#1e293b',
      '--p-primary-950': '#020617',
      '--p-primary-color': 'var(--p-primary-950)',
      '--p-primary-contrast-color': '#ffffff',
      '--primary-text-color': 'var(--p-primary-600)',
    }),
    rule('.p-button', { background: 'var(--p-primary-color)', color: 'var(--p-primary-contrast-color)' }),
    rule('.p-button:hover', { background: 'var(--p-primary-800)' }),
    rule('.bg-primary-600', { 'background-color': 'var(--p-primary-600)' }),
    rule('.menu a.active', { color: 'var(--primary-text-color)' }),
  ];
  const page = { background: 'rgb(255, 255, 255)', text: 'rgb(2, 6, 23)' };
  const samples = [
    sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
    sample({ text: 'rgb(71, 85, 105)', textArea: 20_000, textBackground: 'rgb(255, 255, 255)' }),
    ...Array.from({ length: 4 }, () => sample({ text: 'rgb(71, 85, 105)', textArea: 600, textBackground: 'rgb(255, 255, 255)', interactive: true })),
    ...Array.from({ length: 20 }, () =>
      sample({ background: 'rgb(2, 6, 23)', backgroundArea: 4000, text: 'rgb(255, 255, 255)', textArea: 800, textBackground: 'rgb(2, 6, 23)', interactive: true }),
    ),
  ];

  it('keeps the fills document-wide but places the text steps only on the rules that fill with them', () => {
    const { roles } = analyze({ rules, samples, page });
    expect(roles.primary?.source).toBe('#020617');
    expect(roles.primary?.variables).toEqual([
      { name: '--p-primary-800', scope: ':root', value: '#1e293b' },
      { name: '--p-primary-950', scope: ':root', value: '#020617' },
      { name: '--p-primary-600', scope: '.bg-primary-600', value: '#475569', hostScope: ':root' },
    ]);
    expect(names(roles.primary, 'foregroundVariables')).toEqual(['--p-primary-contrast-color@:root']);
  });
});

describe('analyze: nothing to theme', () => {
  const greyPage = [
    sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
    sample({ text: 'rgb(24, 24, 27)', textArea: 40_000, textBackground: 'rgb(255, 255, 255)' }),
    ...buttons('rgb(24, 24, 27)', 'rgb(255, 255, 255)', 4),
  ];

  it('says a black-and-white design is neutral', () => {
    const result = analyze({
      rules: [rule(':root', { '--color-zinc-900': '#18181b' }), rule('.btn', { background: 'var(--color-zinc-900)' })],
      samples: greyPage,
      page: { background: 'rgb(255, 255, 255)', text: 'rgb(24, 24, 27)' },
    });
    expect(result.roles.primary).toBeUndefined();
    expect(result.nothingToTheme).toEqual({ reason: 'neutral', colors: [] });
  });

  it('names a brand colour only an HTML attribute paints as unreachable', () => {
    const result = analyze({
      rules: [rule('body', { color: '#000' }), rule('a', { color: '#828282' })],
      samples: [
        ...greyPage,
        sample({ background: 'rgb(255, 102, 0)', backgroundArea: 30_000 }),
        ...Array.from({ length: 5 }, () => sample({ text: 'rgb(130, 130, 130)', textArea: 400, textBackground: 'rgb(255, 255, 255)', interactive: true })),
      ],
      page: { background: 'rgb(255, 255, 255)', text: 'rgb(0, 0, 0)' },
    });
    expect(result.roles.primary).toBeUndefined();
    expect(result.nothingToTheme).toEqual({ reason: 'unreachable', colors: ['#ff6600'] });
  });

  it('is null once a brand role is found', () => {
    const result = analyze({
      rules: [rule('.btn', { background: '#e67e22' })],
      samples: [...greyPage, ...buttons('rgb(230, 126, 34)', 'rgb(255, 255, 255)', 3)],
      page: WHITE_PAGE,
    });
    expect(result.roles.primary?.source).toBe('#e67e22');
    expect(result.nothingToTheme).toBeNull();
  });
});

describe('analyze: declarations in a @media block that does not apply now (Django dark scheme)', () => {
  const rules = [
    rule(':root', { '--primary': '#44b78b', '--card-bg': '#c9f0dd', '--card-dark': '#0c4b33' }),
    rule('html:not([data-theme="light"])', { '--card-bg': '#0c4b33', '--only-dark': '#2b8c67' }, true),
    rule('.btn', { background: 'var(--primary)' }),
  ];
  const samples = [...bodySamples, ...buttons('rgb(68, 183, 139)', 'rgb(255, 255, 255)', 6)];
  const readActiveValues = () => new Map([['--primary', '#44b78b'], ['--card-bg', '#c9f0dd'], ['--card-dark', '#0c4b33']]);

  it('binds no declaration that would replace, unconditionally, the value the page takes now', () => {
    const { roles } = analyze({ rules, samples, page: WHITE_PAGE, readActiveValues });
    expect(names(roles.primary)).toContain('--card-bg@:root');
    expect(names(roles.primary)).not.toContain('--card-bg@html:not([data-theme="light"])');
    // A name the page takes from nowhere else stays bound: it can clobber nothing.
    expect(names(roles.primary)).toContain('--only-dark@html:not([data-theme="light"])');
  });
});

describe('analyze: where a brand role is written as text (textOn)', () => {
  const rules = [
    rule(':root', { '--blue': '#3776ab', '--band': '#1c3b56', '--yellow': '#ffd343' }),
    rule('.btn', { background: 'var(--blue)' }),
    rule('.cta', { background: 'var(--yellow)' }),
    rule('.band h1', { color: 'var(--yellow)' }),
  ];
  const samples = [
    ...bodySamples,
    ...buttons('rgb(55, 118, 171)', 'rgb(255, 255, 255)', 8),
    ...buttons('rgb(255, 211, 67)', 'rgb(77, 77, 77)', 4),
    sample({ background: 'rgb(28, 59, 86)', backgroundArea: 200_000 }),
    sample({ text: 'rgb(255, 211, 67)', textArea: 9000, textBackground: 'rgb(28, 59, 86)' }),
    sample({ text: 'rgb(255, 211, 67)', textArea: 3000, textBackground: 'rgb(28, 59, 86)', interactive: true }),
    sample({ text: 'rgb(255, 211, 67)', textArea: 500, textBackground: 'rgb(255, 255, 255)' }),
  ];

  it('records the readable pairs, heaviest first, and not the grey labels the ramp sits under', () => {
    const { roles } = analyze({ rules, samples, page: WHITE_PAGE });
    expect(roles.secondary?.source).toBe('#ffd343');
    // Yellow on white (1.5:1) was never readable; the grey label on the yellow button is not the role written as text.
    expect(roles.secondary?.textOn).toEqual([{ text: '#ffd343', background: '#1c3b56' }]);
    expect(roles.primary?.textOn).toBeUndefined();
  });
});
