import { describe, expect, it } from 'vitest';
import { collapseBindings } from './collapse.js';
import type { DiscoveredVariable } from './model.js';
import { parseVariableColor } from './color-values.js';

function variable(name: string, scope: string, value: string, baseScope = false): DiscoveredVariable {
  const parsed = parseVariableColor(value);
  if (!parsed) throw new Error(value);
  return { ...parsed, name, scope, value, alias: false, active: false, baseScope, inactive: false };
}

describe('collapseBindings', () => {
  it('merges one declaration repeated across many hashed scopes into selector lists', () => {
    const scopes = Array.from({ length: 100 }, (_, i) => `.css-var-_R_${i.toString(36)}abc_`);
    const variables = scopes.flatMap((scope) => [variable('--ant-color-primary', scope, '#1677ff'), variable('--ant-color-primary-hover', scope, '#4096ff')]);
    const { bindings, dropped } = collapseBindings(variables);
    expect(dropped).toBe(0);
    expect(bindings.length).toBeLessThan(20);
    for (const binding of bindings) expect(binding.scope.length).toBeLessThanOrEqual(480);
    const covered = bindings.filter((b) => b.name === '--ant-color-primary').flatMap((b) => b.scope.split(', '));
    expect(covered).toEqual(scopes);
  });

  it('keeps first-seen order and never merges scopes with pseudo-classes or differing values', () => {
    const variables = [
      variable('--primary', ':root', '#0d6efd', true),
      variable('--primary', '.dark', '#3b82f6'),
      variable('--primary', '.a', '#0d6efd'),
      variable('--primary', '.b', '#0d6efd'),
      variable('--primary', '.c:hover', '#0d6efd'),
      variable('--primary', '.d:hover', '#0d6efd'),
    ];
    expect(collapseBindings(variables).bindings.map((b) => b.scope)).toEqual([':root', '.dark', '.a, .b', '.c:hover', '.d:hover']);
  });

  it('merges theme zones that re-declare a token set, one run per value, without moving a value past another', () => {
    // Carbon: every theme class re-declares every token; neighbouring themes share values.
    const themes: [string, string][] = [
      ['.cds--white', '#0f62fe'],
      ['.cds--g10', '#0f62fe'],
      ['.cds--g90', '#4589ff'],
      ['.cds--g100', '#4589ff'],
      ['.cds--chart-holder', '#0f62fe'],
      ['.cds--chart-holder[data-carbon-theme=g10]', '#0f62fe'],
    ];
    const names = Array.from({ length: 50 }, (_, i) => `--cds-token-${i}`);
    const variables = themes.flatMap(([scope, value]) => names.map((name) => variable(name, scope, value)));
    const { bindings, dropped } = collapseBindings(variables, 400);
    expect(dropped).toBe(0);
    expect(bindings).toHaveLength(150);
    expect(bindings.filter((b) => b.name === '--cds-token-0')).toEqual([
      { name: '--cds-token-0', scope: '.cds--white, .cds--g10', value: '#0f62fe' },
      { name: '--cds-token-0', scope: '.cds--g90, .cds--g100', value: '#4589ff' },
      { name: '--cds-token-0', scope: '.cds--chart-holder, .cds--chart-holder[data-carbon-theme=g10]', value: '#0f62fe' },
    ]);
  });

  it('ends a run at a pseudo-class scope with another value, but not at one with the same value', () => {
    const variables = [
      variable('--x', '.a', '#0d6efd'),
      variable('--x', '.a:hover', '#0d6efd'),
      variable('--x', '.b', '#0d6efd'),
      variable('--x', '.b:hover', '#3b82f6'),
      variable('--x', '.c', '#0d6efd'),
      variable('--x', '.d', '#0d6efd'),
    ];
    expect(collapseBindings(variables).bindings.map((b) => b.scope)).toEqual(['.a, .b', '.a:hover', '.b:hover', '.c, .d']);
  });

  it('caps the list, dropping scoped declarations before document-wide ones, and says how many', () => {
    const variables = [
      variable('--x', ':root', '#0d6efd', true),
      ...Array.from({ length: 10 }, (_, i) => variable(`--y${i}`, `.s${i}:hover`, '#0d6efd')),
      variable('--z', 'html', '#0d6efd', true),
    ];
    const { bindings, dropped } = collapseBindings(variables, 5);
    expect(dropped).toBe(7);
    expect(bindings.map((b) => b.name)).toEqual(['--x', '--y0', '--y1', '--y2', '--z']);
  });
});
