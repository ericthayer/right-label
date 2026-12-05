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
    ];
    expect(collapseBindings(variables).bindings.map((b) => b.scope)).toEqual([':root', '.dark', '.a', '.b']);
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
