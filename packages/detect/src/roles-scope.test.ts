import { describe, expect, it } from 'vitest';
import type { RoleBinding } from '@right-label/core';
import { analyze } from './analyze.js';
import { lightDarkLight } from './color-values.js';
import { rule, sample } from './test-helpers.js';

const names = (binding: RoleBinding | undefined): string[] => (binding?.variables ?? []).map((v) => `${v.name}@${v.scope}`);
const WHITE_PAGE = { background: 'rgb(255, 255, 255)', text: 'rgb(23, 23, 23)' };
const page = [
  sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1_000_000 }),
  sample({ text: 'rgb(23, 23, 23)', textArea: 40_000, textBackground: 'rgb(255, 255, 255)' }),
];
const buttons = (background: string, text: string, n = 2): ReturnType<typeof sample>[] =>
  Array.from({ length: n }, () => sample({ background, backgroundArea: 4000, text, textArea: 800, textBackground: background, interactive: true }));

describe('named scales that are not the role ramp', () => {
  it('leave a tinted-grey scale named for a chromatic role unbound', () => {
    const report = analyze({
      rules: [
        rule(':root', {
          '--palette-secondary-main': '#9c27b0',
          '--palette-secondary-light': '#ba68c8',
          '--docs-palette-secondary-200': 'hsl(215, 15%, 89%)',
          '--docs-palette-secondary-600': 'hsl(215, 15%, 50%)',
          '--palette-primary-main': '#1976d2',
          '--palette-primary-50': 'hsl(210, 100%, 96%)',
        }),
      ],
      samples: [...page, ...buttons('rgb(25, 118, 210)', 'rgb(255, 255, 255)'), ...buttons('rgb(156, 39, 176)', 'rgb(255, 255, 255)')],
      page: WHITE_PAGE,
    });
    expect(names(report.roles.secondary)).toEqual(['--palette-secondary-main@:root', '--palette-secondary-light@:root']);
    expect(names(report.roles.primary)).toEqual(['--palette-primary-main@:root', '--palette-primary-50@:root']);
    expect(report.binding.offHueNamed).toContain('--docs-palette-secondary-600@:root');
  });

  it('ignore a role colour declared only in a theme scope the page does not use', () => {
    const { roles } = analyze({
      rules: [rule(':root', { '--primary': '#171717', '--accent': '#f5f5f5' }), rule('.theme-blue', { '--accent': '#0a0c56' })],
      samples: [...page, ...buttons('rgb(23, 23, 23)', 'rgb(250, 250, 250)')],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#171717');
    expect(roles.accent).toBeUndefined();
  });
});

describe('a grey secondary', () => {
  it('binds only component variables in rules that name the role, in its exact colour', () => {
    const { roles } = analyze({
      rules: [
        rule(':root', { '--bs-primary': '#0d6efd', '--bs-secondary': '#6c757d', '--bs-secondary-rgb': '108, 117, 125' }),
        rule('.btn-secondary', { '--bs-btn-bg': '#6c757d', '--bs-btn-color': '#fff', '--bs-btn-hover-bg': '#5c636a' }),
        rule('.btn-outline-secondary', { '--bs-btn-color': '#6c757d', '--bs-btn-border-color': '#6c757d' }),
        rule('.link-secondary', { color: 'rgba(var(--bs-secondary-rgb), 1)' }),
        rule('.card', { '--bs-card-border-color': '#6c757d' }),
      ],
      samples: [...page, ...buttons('rgb(13, 110, 253)', 'rgb(255, 255, 255)'), ...buttons('rgb(108, 117, 125)', 'rgb(255, 255, 255)')],
      page: WHITE_PAGE,
    });
    expect(roles.secondary?.source).toBe('#6c757d');
    expect(names(roles.secondary)).toEqual([
      '--bs-btn-bg@.btn-secondary',
      '--bs-btn-color@.btn-outline-secondary',
      '--bs-btn-border-color@.btn-outline-secondary',
    ]);
    expect(roles.secondary?.foregroundVariables?.map((v) => `${v.name}@${v.scope}`)).toEqual(['--bs-btn-color@.btn-secondary']);
    expect(roles.secondary?.literals).toEqual([]);
  });
});

describe('aliases into another scale, and light-dark()', () => {
  it('reads the light argument of light-dark()', () => {
    expect(lightDarkLight('light-dark(#020617, #09090b)')).toBe('#020617');
    expect(lightDarkLight('light-dark(rgb(0 0 0 / 50%), white)')).toBe('rgb(0 0 0 / 50%)');
    expect(lightDarkLight('#020617')).toBeNull();
  });

  it('binds a primary alias of a neutral scale itself, with its resolved colour, except far grey steps', () => {
    const { roles } = analyze({
      rules: [
        rule(':root', {
          '--p-surface-950': 'light-dark(#020617, #09090b)',
          '--p-surface-700': 'light-dark(#334155, #3f3f46)',
          '--p-surface-200': 'light-dark(#e2e8f0, #e4e4e7)',
          '--p-primary-950': 'var(--p-surface-950)',
          '--p-primary-700': 'var(--p-surface-700)',
          '--p-primary-200': 'var(--p-surface-200)',
          '--p-primary-color': 'var(--p-primary-950)',
        }),
        rule('.p-button', { background: 'var(--p-primary-color)' }),
      ],
      samples: [...page, ...buttons('rgb(2, 6, 23)', 'rgb(255, 255, 255)', 3)],
      page: WHITE_PAGE,
    });
    expect(roles.primary?.source).toBe('#020617');
    expect(roles.primary?.variables).toEqual([
      { name: '--p-primary-950', scope: ':root', value: '#020617' },
      { name: '--p-primary-700', scope: ':root', value: '#334155' },
    ]);
  });
});
