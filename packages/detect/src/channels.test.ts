import { describe, expect, it } from 'vitest';
import { compileTheme } from '@right-label/core';
import { analyze, type AnalysisInput } from './analyze.js';
import { discoverSplitColors } from './channels.js';
import { collectRawVariables } from './variables.js';
import { rule, sample } from './test-helpers.js';

/** Bulma 1.x: role colours split into `-h`, `-s`, `-l` siblings, recombined at every use site. */
const bulmaRules = [
  rule(':root', {
    '--bulma-scheme-h': '221',
    '--bulma-scheme-s': '14%',
    '--bulma-primary-h': '171deg',
    '--bulma-primary-s': '100%',
    '--bulma-primary-l': '41%',
    '--bulma-primary': 'hsla(var(--bulma-primary-h), var(--bulma-primary-s), var(--bulma-primary-l), 1)',
    '--bulma-primary-light-l': 'var(--bulma-primary-90-l)',
    '--bulma-link-h': '233deg',
    '--bulma-link-s': '100%',
    '--bulma-link-l': '63%',
    '--bulma-link': 'hsl(var(--bulma-link-h), var(--bulma-link-s), var(--bulma-link-l))',
    '--bulma-danger-h': '348deg',
    '--bulma-danger-s': '100%',
    '--bulma-danger-l': '70%',
    '--bulma-text-h': '221deg',
    '--bulma-text-s': '14%',
    '--bulma-text-l': '29%',
  }),
  rule(':root', { '--bulma-primary-l': '30%' }, true),
  rule('.button.is-primary', { '--bulma-button-h': 'var(--bulma-primary-h)', '--bulma-button-s': 'var(--bulma-primary-s)' }),
  rule('.button', {
    'background-color': 'hsl(var(--bulma-button-h), var(--bulma-button-s), calc(var(--bulma-button-background-l) + var(--bulma-button-background-l-delta)))',
  }),
];

const teal = 'rgb(0, 209, 178)';
const blue = 'rgb(66, 88, 255)';
const input: AnalysisInput = {
  rules: bulmaRules,
  samples: [
    sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
    sample({ text: 'rgb(64, 70, 84)', textArea: 30_000, textBackground: 'rgb(255, 255, 255)' }),
    ...Array.from({ length: 4 }, () => sample({ background: teal, backgroundArea: 4000, interactive: true })),
    ...Array.from({ length: 2 }, () => sample({ text: blue, textArea: 900, interactive: true, textBackground: 'rgb(255, 255, 255)' })),
  ],
  page: { background: 'rgb(255, 255, 255)', text: 'rgb(64, 70, 84)' },
};

describe('split HSL channel variables', () => {
  it('finds complete active groups only', () => {
    const found = discoverSplitColors(collectRawVariables(bulmaRules));
    expect(found.map((group) => `${group.stem} ${group.hex}`)).toEqual([
      '--bulma-primary #00d1b2',
      '--bulma-link #4258ff',
      '--bulma-danger #ff6685',
      '--bulma-text #404654',
    ]);
  });

  const { roles, coverage } = analyze(input);

  it('binds the siblings of a brand colour as channels, never status, neutral or off-ramp ones', () => {
    expect(roles.primary?.source).toBe('#00d1b2');
    expect(roles.primary?.variables).toEqual([
      { name: '--bulma-primary-h', scope: ':root', value: '171deg', channel: 'h' },
      { name: '--bulma-primary-s', scope: ':root', value: '100%', channel: 's' },
      { name: '--bulma-primary-l', scope: ':root', value: '41%', channel: 'l' },
    ]);
    const all = Object.values(roles).flatMap((binding) => binding.variables.map((v) => v.name));
    expect(all.some((name) => /danger|text|scheme|link/.test(name))).toBe(false);
    expect(coverage).toBeGreaterThan(0);
  });

  it('compiles to channels that recompose the brand colour', () => {
    const { css } = compileTheme({ version: 1, name: 't', colors: { primary: '#e8590c' }, logos: {} }, { version: 1, pinned: false, roles, logoSlots: [] });
    expect(css).toMatch(/--bulma-primary-h: [\d.]+deg;/);
    expect(css).toMatch(/--bulma-primary-s: [\d.]+%;/);
    expect(css).toMatch(/--bulma-primary-l: [\d.]+%;/);
  });
});

describe('split HSL channel variables without a role name', () => {
  it('join the ramp their colour is in', () => {
    const rules = [...bulmaRules, rule('.hero', { '--teal-h': '172', '--teal-s': '100%', '--teal-l': '33%' })];
    const { roles } = analyze({ ...input, rules });
    expect(roles.primary?.variables.filter((v) => v.scope === '.hero').map((v) => `${v.name}:${v.channel}`)).toEqual([
      '--teal-h:h',
      '--teal-s:s',
      '--teal-l:l',
    ]);
  });
});
