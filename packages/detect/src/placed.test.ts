import { describe, expect, it } from 'vitest';
import { placeOnBackgrounds } from './placed.js';
import { rule } from './test-helpers.js';
import { collectRawVariables, resolveVariables, VariableResolver } from './variables.js';

function variablesOf(rules: ReturnType<typeof rule>[]) {
  const raw = collectRawVariables(rules);
  return resolveVariables(raw, new VariableResolver(raw));
}

describe('placeOnBackgrounds', () => {
  const rules = [
    rule(':root', { '--primary': '#000', '--ink': 'var(--primary)', '--mixed': 'var(--primary)' }),
    rule('.other', { '--mixed': 'var(--accent)', '--accent': '#00f' }),
    rule('.bg-primary', { 'background-color': 'var(--primary)' }),
    rule('.bg-ink', { background: 'var(--ink)' }),
    rule('.bg-mixed', { background: 'var(--mixed)' }),
    rule('.text-primary', { color: 'var(--primary)', 'border-color': 'var(--primary)' }),
  ];
  const variables = variablesOf(rules);
  const bound = variables.filter((v) => v.name === '--primary');

  it('places bound names and their consistent aliases on background rules only', () => {
    const { bindings } = placeOnBackgrounds(bound, [], variables, rules);
    expect(bindings.map((b) => `${b.name}@${b.scope}`)).toEqual(['--primary@.bg-primary', '--ink@.bg-ink']);
    expect(bindings[0]).toEqual({ name: '--primary', scope: '.bg-primary', value: '#000', hostScope: ':root' });
  });

  it('caps the bindings', () => {
    expect(placeOnBackgrounds(bound, [], variables, rules, 1)).toMatchObject({ dropped: 1 });
  });
});
