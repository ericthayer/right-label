import { describe, expect, it } from 'vitest';
import type { DiscoveredVariable } from './model.js';
import { isStatusVariable, statusAliasTargets, statusVariableHexes } from './status.js';
import { hexOf } from './test-helpers.js';

/** `resolved`: what an alias resolves to (irrelevant to most tests). */
function variable(name: string, value: string, scope = ':root', resolved = '#000000'): DiscoveredVariable {
  const alias = /^\s*var\(/.test(value);
  const hex = hexOf(alias ? resolved : value);
  return { name, scope, value, alias, active: true, baseScope: scope === ':root', inactive: false, hex, color: { l: 0, c: 0, h: 0, alpha: 1 } };
}

describe('statusAliasTargets', () => {
  it('marks the palette scale a status alias points at (Shoelace danger -> red)', () => {
    const targets = statusAliasTargets([
      variable('--sl-color-red-600', '#dc2626'),
      variable('--sl-color-red-700', '#b91c1c'),
      variable('--sl-color-danger-600', 'var(--sl-color-red-600)'),
      variable('--sl-color-danger-700', 'var(--sl-color-red-700)'),
      variable('--sl-color-primary-600', 'var(--sl-color-sky-600)'),
    ]);
    expect([...targets].sort()).toEqual(['--sl-color-red-600', '--sl-color-red-700']);
  });

  it('follows alias chains', () => {
    const targets = statusAliasTargets([
      variable('--fg-error', 'var(--red-solid)'),
      variable('--red-solid', 'var(--red-600)'),
      variable('--red-600', '#dc2626'),
    ]);
    expect(targets).toEqual(new Set(['--red-solid', '--red-600']));
  });

  it('leaves a palette step a brand name points at too (a red brand)', () => {
    const targets = statusAliasTargets([
      variable('--primary', 'var(--red-600)'),
      variable('--danger', 'var(--red-600)'),
      variable('--danger-hover', 'var(--red-700)'),
    ]);
    expect(targets).toEqual(new Set(['--red-700']));
  });

  it('a status scope marks only its own target, not what the name points at elsewhere (Chakra colour palettes)', () => {
    const targets = statusAliasTargets([
      variable('--chakra-colors-color-palette-600', 'var(--chakra-colors-red-600)', '.css-a:is([aria-invalid="true"])'),
      variable('--chakra-colors-color-palette-600', 'var(--chakra-colors-purple-600)', '.css-b'),
      variable('--bg', 'var(--chakra-colors-color-palette-600)', '.css-c'),
    ]);
    expect(targets).toEqual(new Set(['--chakra-colors-red-600']));
  });
});

describe('isStatusVariable / statusVariableHexes', () => {
  const variables = [
    variable('--bs-danger', '#dc3545'),
    variable('--bs-btn-bg', '#198754', '.btn-success'),
    variable('--sl-color-red-600', '#dc2626'),
    variable('--sl-color-danger-600', 'var(--sl-color-red-600)', ':root', '#dc2626'),
    variable('--bs-primary', '#0d6efd'),
  ];
  it('tags status names, status scopes and status alias targets', () => {
    const targets = statusAliasTargets(variables);
    expect(variables.filter((v) => isStatusVariable(v, targets)).map((v) => v.name)).toEqual([
      '--bs-danger',
      '--bs-btn-bg',
      '--sl-color-red-600',
      '--sl-color-danger-600',
    ]);
    expect(statusVariableHexes(variables)).toEqual(new Set(['#dc3545', '#198754', '#dc2626']));
  });
});
