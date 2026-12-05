import { describe, expect, it } from 'vitest';
import type { RoleBinding } from '@right-label/core';
import { analyze, type AnalysisInput } from './analyze.js';
import { farGreyStep, offRamp } from './bindings.js';
import { parseCssColor } from './color-values.js';
import { rule, sample } from './test-helpers.js';

const names = (binding: RoleBinding | undefined): string[] => (binding?.variables ?? []).map((v) => v.name);
const oklch = (value: string) => {
  const parsed = parseCssColor(value);
  if (!parsed) throw new Error(value);
  return parsed.color;
};

const WHITE_PAGE = { background: 'rgb(255, 255, 255)', text: 'rgb(23, 23, 23)' };
const page = [
  sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
  sample({ text: 'rgb(23, 23, 23)', textArea: 40_000, textBackground: 'rgb(255, 255, 255)' }),
];
const buttons = (background: string, text: string, n = 2): ReturnType<typeof sample>[] =>
  Array.from({ length: n }, () => sample({ background, backgroundArea: 4000, text, textArea: 800, textBackground: background, interactive: true }));

describe('a black or grey brand binds by name only', () => {
  const input: AnalysisInput = {
    rules: [
      rule(':root', {
        '--primary': '#171717',
        '--primary-foreground': '#fafafa',
        '--sidebar-primary': '#171717',
        '--card-foreground': '#171717',
        '--popover-foreground': '#171717',
        '--color-black': '#000',
        '--foreground': '#171717',
        '--background': '#fff',
        '--secondary': '#f5f5f5',
        '--accent': '#f5f5f5',
        '--color-neutral-100': '#f5f5f5',
      }),
      rule('h1', { color: '#171717' }),
    ],
    samples: [...page, ...buttons('rgb(23, 23, 23)', 'rgb(250, 250, 250)'), ...buttons('rgb(245, 245, 245)', 'rgb(23, 23, 23)')],
    page: WHITE_PAGE,
  };
  const { roles } = analyze(input);

  it('takes the named grey as primary, with its own names and no value matches', () => {
    expect(roles.primary?.source).toBe('#171717');
    expect(names(roles.primary)).toEqual(['--primary', '--sidebar-primary']);
    expect(roles.primary?.literals).toEqual([]);
    expect(roles.primary?.foregroundVariables?.map((v) => v.name)).toEqual(['--primary-foreground']);
  });

  it('reports a grey secondary and accent but binds nothing to them', () => {
    expect(roles.secondary).toMatchObject({ source: '#f5f5f5', variables: [], literals: [] });
    expect(roles.accent).toMatchObject({ source: '#f5f5f5', variables: [], literals: [] });
  });

  it('leaves the text colours on the text role', () => {
    expect(names(roles.text)).toContain('--foreground');
    for (const role of ['primary', 'secondary', 'accent'] as const) expect(names(roles[role])).not.toContain('--card-foreground');
  });

  it('drops a grey named secondary nothing interactive is painted with', () => {
    const quiet = analyze({ ...input, samples: [...page, ...buttons('rgb(23, 23, 23)', 'rgb(250, 250, 250)')] });
    expect(quiet.roles.secondary).toBeUndefined();
  });
});

describe('neutral names never join a chromatic brand', () => {
  const { roles } = analyze({
    rules: [
      rule(':root', {
        '--mui-palette-primary-main': '#1976d2',
        '--acme-text-primary': '#1a1e23',
        '--acme-text-secondary': '#4b5563',
        '--color-slate-500': '#64748b',
        '--color-blue-600': '#2563eb',
        '--slate-a3': '#0000330f',
        '--indigo-a9': '#1d4ed8f0',
      }),
      rule('.chip', { color: '#566481', 'border-color': '#64748b' }),
    ],
    samples: [...page, ...buttons('rgb(25, 118, 210)', 'rgb(255, 255, 255)')],
    page: WHITE_PAGE,
  });

  it('keeps grey scales, text slots and faint translucent steps out', () => {
    expect(names(roles.primary)).toEqual(['--mui-palette-primary-main', '--color-blue-600', '--indigo-a9']);
    expect(roles.primary?.literals).not.toContain('#566481');
    expect(roles.primary?.literals).not.toContain('#64748b');
  });

  it('reads the namespaced text slot as text', () => {
    expect(roles.secondary).toBeUndefined();
  });
});

describe('name-bound variables far from the role hue', () => {
  const report = analyze({
    rules: [
      rule(':root', { '--brand-colour': '#1d70b8', '--primary-hover': '#0b5c3e' }),
      rule('.btn', { 'background-color': '#0f7a52', color: '#fff' }),
    ],
    samples: [...page, ...buttons('rgb(15, 122, 82)', 'rgb(255, 255, 255)', 3)],
    page: WHITE_PAGE,
  });

  it('are left unbound and reported', () => {
    expect(report.roles.primary?.source).toBe('#0f7a52');
    expect(names(report.roles.primary)).toEqual(['--primary-hover']);
    expect(report.binding.offHueNamed).toEqual(['--brand-colour@:root']);
  });

  it('offRamp: another hue, or any hue under a grey source', () => {
    expect(offRamp(oklch('#1d70b8'), oklch('#0f7a52'))).toBe(true);
    expect(offRamp(oklch('#0b5c3e'), oklch('#0f7a52'))).toBe(false);
    expect(offRamp(oklch('#0f62fe'), oklch('#171717'))).toBe(true);
    expect(offRamp(oklch('#f5f5f5'), oklch('#0f7a52'))).toBe(false);
  });
});

describe('status and code colours', () => {
  it('keep a red danger button out of a red brand ramp', () => {
    const { roles } = analyze({
      rules: [rule('.btn', { background: '#e8590c' }), rule('.btn-delete', { background: '#e03131' })],
      samples: [
        ...page,
        ...buttons('rgb(232, 89, 12)', 'rgb(255, 255, 255)', 3),
        ...buttons('rgb(224, 49, 49)', 'rgb(255, 255, 255)', 2).map((s) => ({ ...s, context: 'status' as const })),
      ],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#e8590c');
    expect(roles.primary?.literals).toEqual(['#e8590c']);
  });

  it('never become an unnamed secondary or accent', () => {
    const code = (color: string): ReturnType<typeof sample> =>
      sample({ text: color, textArea: 30_000, textBackground: 'rgb(255, 255, 255)', interactive: true, context: 'code' });
    const { roles } = analyze({
      rules: [rule('.btn', { background: '#1971c2' }), rule('.token.keyword', { color: '#cf222e' }), rule('.token.string', { color: '#116329' })],
      samples: [...page, ...buttons('rgb(25, 113, 194)', 'rgb(255, 255, 255)', 3), ...[1, 2, 3].flatMap(() => [code('rgb(207, 34, 46)'), code('rgb(17, 99, 41)')])],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#1971c2');
    expect(roles.secondary).toBeUndefined();
    expect(roles.accent).toBeUndefined();
  });
});

describe('palette demos', () => {
  it('do not turn one swatch among many into a secondary', () => {
    const swatches = ['rgb(169, 227, 75)', 'rgb(201, 42, 42)', 'rgb(76, 110, 245)', 'rgb(21, 170, 191)'];
    const { roles } = analyze({
      rules: [rule(':root', { '--c-blue': '#228be6', '--c-lime': '#a9e34b', '--c-red': '#c92a2a', '--c-indigo': '#4c6ef5', '--c-cyan': '#15aabf' })],
      samples: [...page, ...buttons('rgb(34, 139, 230)', 'rgb(255, 255, 255)', 12), ...swatches.flatMap((c) => buttons(c, 'rgb(255, 255, 255)', 3))],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#228be6');
    expect(roles.secondary).toBeUndefined();
    expect(roles.accent).toBeUndefined();
  });

  it('give two button hues of similar weight both free roles when nothing else competes', () => {
    const { roles } = analyze({
      rules: [rule('.btn', { background: '#ffc832' }), rule('.b2', { background: '#2e2459' }), rule('.b3', { background: '#a72145' })],
      samples: [
        ...page,
        ...buttons('rgb(255, 200, 50)', 'rgb(0, 0, 0)', 12),
        ...buttons('rgb(46, 36, 89)', 'rgb(255, 255, 255)', 4),
        ...buttons('rgb(167, 33, 69)', 'rgb(255, 255, 255)', 3),
      ],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#ffc832');
    expect(roles.secondary?.source).toBe('#2e2459');
    expect(roles.accent?.source).toBe('#a72145');
  });
});

describe('farGreyStep', () => {
  it('drops numbered steps of a grey ramp far in lightness from the source, never the role itself or a chromatic ramp', () => {
    expect(farGreyStep('--p-primary-200', oklch('#e2e8f0'), oklch('#020617'))).toBe(true);
    expect(farGreyStep('--p-primary-800', oklch('#1e293b'), oklch('#020617'))).toBe(false);
    expect(farGreyStep('--primary', oklch('#e5e5e5'), oklch('#171717'))).toBe(false);
    expect(farGreyStep('--blue-100', oklch('#dbeafe'), oklch('#2563eb'))).toBe(false);
  });
});

describe('on a tinted page', () => {
  const { roles } = analyze({
    rules: [rule('.btn', { background: '#3776ab' }), rule('.shade', { background: 'rgba(0, 0, 0, 0.1)', 'border-color': 'rgba(55, 118, 171, 0.2)' }), rule('.cta', { background: '#ffd343' })],
    samples: [
      sample({ background: 'rgb(43, 91, 132)', backgroundArea: 2_000_000 }),
      sample({ text: 'rgb(255, 255, 255)', textArea: 40_000, textBackground: 'rgb(43, 91, 132)' }),
      ...buttons('rgb(55, 118, 171)', 'rgb(255, 255, 255)', 3),
      ...buttons('rgb(255, 211, 67)', 'rgb(0, 0, 0)', 4),
    ],
    page: { background: 'rgb(43, 91, 132)', text: 'rgb(255, 255, 255)' },
  });

  it('keeps a translucent black out of the brand ramp the surface tints it towards', () => {
    expect(roles.primary?.literals).toContain('#3776ab33');
    expect(roles.primary?.literals).not.toContain('#0000001a');
  });

  it('lets a hue every button uses become secondary although the page area is the primary ramp', () => {
    expect(roles.primary?.source).toBe('#3776ab');
    expect(roles.secondary?.source).toBe('#ffd343');
  });
});
