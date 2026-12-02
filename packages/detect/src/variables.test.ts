import { describe, expect, it } from 'vitest';
import { rule } from './test-helpers.js';
import {
  collectRawVariables,
  discoverLiterals,
  isBaseScope,
  resolveVariables,
  VariableResolver,
} from './variables.js';
import type { DiscoveredVariable, RuleRecord } from './model.js';

function discover(rules: readonly RuleRecord[], active: Record<string, string> = {}): DiscoveredVariable[] {
  const raw = collectRawVariables(rules);
  return resolveVariables(raw, new VariableResolver(raw), new Map(Object.entries(active)));
}

describe('isBaseScope', () => {
  it.each([':root', 'html', 'body', ':root, :host', ':root,[data-bs-theme=light]', '*', ':root.light'])('%s is base', (scope) => {
    expect(isBaseScope(scope)).toBe(true);
  });
  it.each(['.dark', '[data-theme=dark]', '.btn-primary', ':root.dark', 'html[data-theme="dark"]'])('%s is not', (scope) => {
    expect(isBaseScope(scope)).toBe(false);
  });
});

describe('variable discovery', () => {
  const rules = [
    rule(':root', {
      '--primary': '221.2 83.2% 53.3%',
      '--brand-rgb': '59, 130, 246',
      '--blue': '#3B82F6',
      '--lch': 'oklch(0.62 0.19 259)',
      '--radius': '0.5rem',
      '--font': 'Inter, sans-serif',
      '--shadow': '0 1px 2px rgba(0,0,0,.1)',
      '--spacing': '4px',
    }),
    rule('.dark', { '--primary': '217.2 91.2% 59.8%' }),
    rule('[data-theme="ocean"]', { '--primary': 'teal' }),
  ];

  it('keeps colour-valued variables only, with scope and authored value', () => {
    const found = discover(rules);
    expect(found.map((v) => `${v.name}@${v.scope}`)).toEqual([
      '--primary@:root',
      '--brand-rgb@:root',
      '--blue@:root',
      '--lch@:root',
      '--primary@.dark',
      '--primary@[data-theme="ocean"]',
    ]);
    expect(found[0]).toMatchObject({ value: '221.2 83.2% 53.3%', hex: '#2563eb', baseScope: true, alias: false });
    expect(found[2]).toMatchObject({ value: '#3B82F6', hex: '#3b82f6' });
    expect(found[4]).toMatchObject({ scope: '.dark', baseScope: false });
  });

  it('marks the declaration that supplies the current root value', () => {
    const light = discover(rules, { '--primary': '221.2 83.2% 53.3%' });
    expect(light.filter((v) => v.active).map((v) => v.scope)).toEqual([':root']);
    const dark = discover(rules, { '--primary': '217.2 91.2% 59.8%' });
    expect(dark.filter((v) => v.active).map((v) => v.scope)).toEqual(['.dark']);
  });

  it('resolves aliases, wrappers and fallbacks, and flags them as aliases', () => {
    const found = discover([
      rule(':root', {
        '--blue-600': '#2563eb',
        '--primary': 'var(--blue-600)',
        '--channels': '13 110 253',
        '--wrapped': 'rgb(var(--channels))',
        '--with-alpha': 'rgb(var(--channels) / 0.5)',
        '--fallback': 'var(--missing, #ff0000)',
        '--broken': 'var(--missing)',
        '--loop-a': 'var(--loop-b)',
        '--loop-b': 'var(--loop-a)',
      }),
      rule('.dark', { '--blue-600': '#60a5fa', '--scoped': 'var(--blue-600)' }),
    ]);
    const byName = new Map(found.map((v) => [`${v.name}@${v.scope}`, v]));
    expect(byName.get('--primary@:root')).toMatchObject({ hex: '#2563eb', alias: true });
    expect(byName.get('--wrapped@:root')).toMatchObject({ hex: '#0d6efd', alias: true });
    expect(byName.get('--with-alpha@:root')?.hex).toBe('#0d6efd80');
    expect(byName.get('--fallback@:root')?.hex).toBe('#ff0000');
    expect(byName.get('--scoped@.dark')?.hex).toBe('#60a5fa');
    expect(byName.has('--broken@:root')).toBe(false);
    expect(byName.has('--loop-a@:root')).toBe(false);
  });

  it('deduplicates repeated declarations and flags inactive media', () => {
    const found = discover([
      rule(':root', { '--bg': '#fff' }),
      rule(':root', { '--bg': '#fff' }),
      rule(':root', { '--bg': '#000' }, true),
    ], { '--bg': '#000' });
    expect(found.map((v) => [v.hex, v.inactive, v.active])).toEqual([
      ['#ffffff', false, false],
      ['#000000', true, false],
    ]);
  });
});

describe('literal discovery', () => {
  const resolver = (rules: readonly RuleRecord[]): VariableResolver => new VariableResolver(collectRawVariables(rules));

  it('counts hard-coded colours in colour properties only', () => {
    const rules = [
      rule('.a', { 'background-color': '#0d6efd', color: '#fff', width: '#0d6efd', '--x': '#123456' }),
      rule('.a:hover', { background: 'linear-gradient(#0d6efd, #0a58ca)', 'box-shadow': '0 0 0 2px rgba(13,110,253,.5)' }),
      rule('.b', { border: '1px solid #dee2e6', 'font-family': 'red', content: '"#ff0000"' }),
    ];
    const { literals } = discoverLiterals(rules, resolver(rules));
    expect([...literals.keys()].sort()).toEqual(['#0a58ca', '#0d6efd', '#0d6efd80', '#dee2e6', '#ffffff']);
    expect(literals.get('#0d6efd')?.count).toBe(2);
  });

  it('counts logical border, column-rule and text-fill colours, longhand and shorthand', () => {
    const rules = [
      rule('.a', { 'border-block-color': '#010101', 'border-inline-color': '#020202', 'border-block-start-color': '#030303' }),
      rule('.b', { 'border-block-end-color': '#040404', 'border-inline-start-color': '#050505', 'border-inline-end-color': '#060606' }),
      rule('.c', { 'column-rule-color': '#070707', '-webkit-text-fill-color': '#080808' }),
      rule('.d', { 'border-inline-start': '2px solid #090909', 'column-rule': '1px dotted #0a0a0a', 'border-block': '1px solid #0b0b0b' }),
    ];
    const { literals } = discoverLiterals(rules, resolver(rules));
    expect([...literals.keys()].sort()).toEqual(
      ['#010101', '#020202', '#030303', '#040404', '#050505', '#060606', '#070707', '#080808', '#090909', '#0a0a0a', '#0b0b0b'],
    );
  });

  it('flags colours used only in status selectors', () => {
    const rules = [
      rule('.alert-danger', { color: '#842029', 'border-color': '#dc3545' }),
      rule('.btn-sale', { 'background-color': '#dc3545' }),
      rule('.is-invalid', { 'border-color': '#842029' }),
    ];
    const { literals } = discoverLiterals(rules, resolver(rules));
    expect(literals.get('#842029')?.semanticOnly).toBe(true);
    expect(literals.get('#dc3545')?.semanticOnly).toBe(false);
  });

  it('pairs a background with the text colour set by the same rule, through variables', () => {
    const rules = [
      rule(':root', { '--primary': '221 83% 53%', '--primary-foreground': '0 0% 100%' }),
      rule('.btn', { 'background-color': 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }),
      rule('.btn-primary', { '--bs-btn-bg': '#0d6efd', '--bs-btn-color': '#fff' }),
      rule('.btn-primary', { 'background-color': 'var(--bs-btn-bg)', color: 'var(--bs-btn-color)' }),
      rule('.legacy', { background: '#e67e22', color: 'white' }),
      rule('.no-text', { background: '#111' }),
    ];
    const { pairings } = discoverLiterals(rules, resolver(rules));
    expect(pairings).toEqual([
      { background: '#2463eb', foreground: '#ffffff' },
      { background: '#0d6efd', foreground: '#ffffff' },
      { background: '#e67e22', foreground: '#ffffff' },
    ]);
  });
});
