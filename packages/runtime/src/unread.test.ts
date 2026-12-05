/**
 * Bug: a later shorthand holding var() shows empty longhands in the CSSOM, so it
 * cannot be re-emitted, and an earlier re-emitted declaration used to beat it.
 * The fakes below are shaped like Chromium's CSSOM (empty longhand, priority
 * kept); happy-dom expands such shorthands differently.
 */
import { describe, expect, it } from 'vitest';
import { buildOverrides, type RuleLike, type SheetLike, type StyleLike } from './overrides.js';

const literals = { '#0d6efd': '#e8590c' };
const options = { baseUrl: 'https://app.test/' };

/** `declarations`: property → value, `!important` suffix allowed; '' is an unreadable longhand. */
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

const rule = (selectorText: string, declarations: Record<string, string>, cssRules?: RuleLike[]): RuleLike =>
  ({ selectorText, style: style(declarations), ...(cssRules ? { cssRules } : {}), [Symbol.toStringTag]: 'CSSStyleRule' }) as RuleLike;
const group = (kind: string, fields: RuleLike, cssRules: RuleLike[]): RuleLike =>
  ({ ...fields, cssRules, [Symbol.toStringTag]: kind }) as RuleLike;
const build = (...rules: RuleLike[]): string[] => {
  const css = buildOverrides([{ cssRules: rules } satisfies SheetLike], literals, options);
  return css === '' ? [] : css.split('\n');
};

/** Longhands a shorthand holding var() shows in Chromium's CSSOM, all unreadable. */
function pending(longhands: readonly string[], important = false): Record<string, string> {
  return Object.fromEntries(longhands.map((name) => [name, important ? ' !important' : '']));
}

const FAMILIES: ReadonlyArray<[string, readonly string[]]> = [
  ['border-top', ['border-top-width', 'border-top-style', 'border-top-color']],
  ['border', ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-width']],
  ['border-inline-start', ['border-inline-start-color', 'border-inline-start-width']],
  ['outline', ['outline-color', 'outline-style', 'outline-width']],
  ['background', ['background-color', 'background-image', 'background-position-x']],
  ['column-rule', ['column-rule-color', 'column-rule-width']],
  ['text-decoration', ['text-decoration-color', 'text-decoration-line']],
];

describe('an unreadable later declaration never loses to an earlier override', () => {
  it('the corpus repro: the later !important var() shorthand is left to win', () => {
    // :root{--line:#dee2e6} .brand{border-top-color:#0d6efd} .border-0{border:0!important}
    // .border-top{border-top:1px solid var(--line)!important}
    const out = build(
      rule('.brand', { 'border-top-color': '#0d6efd' }),
      rule('.border-0', { 'border-top-color': 'currentcolor !important', 'border-top-width': '0px !important' }),
      rule('.border-top', pending(['border-top-width', 'border-top-style', 'border-top-color'], true)),
    );
    // The normal-priority rewrite cannot beat any !important declaration, so nothing else is emitted.
    expect(out).toEqual(['.brand{border-top-color:#e8590c;}']);
  });

  it.each(FAMILIES)('%s: earlier same-priority overrides exclude what the var() shorthand may style', (_name, longhands) => {
    const color = longhands.find((name) => name.endsWith('-color')) ?? '';
    for (const important of [false, true]) {
      const bang = important ? ' !important' : '';
      const out = build(
        rule('.brand', { [color]: `#0d6efd${bang}` }),
        rule('.reset', { [color]: `currentcolor${bang}` }),
        rule('.utility', pending(longhands, important)),
        rule('.after', { [color]: `#0d6efd${bang}` }),
      );
      const value = (hex: string): string => `${color}:${hex}${important ? '!important' : ''};`;
      expect(out).toEqual([
        `.brand:not(:where(.utility)){${value('#e8590c')}}`,
        `.reset:not(:where(.utility)){${value('currentcolor')}}`,
        `.after{${value('#e8590c')}}`,
      ]);
      // Never the shorthand, never a width or style part.
      expect(out.join('')).not.toMatch(/-(width|style|line|position-x):|(border|outline|background|column-rule|text-decoration|border-top|border-inline-start):/);
    }
  });

  it('ignores an unreadable declaration of the other priority', () => {
    const out = build(
      rule('.brand', { 'outline-color': '#0d6efd' }),
      rule('.utility', pending(['outline-color', 'outline-width'], true)),
    );
    expect(out).toEqual(['.brand{outline-color:#e8590c;}']);
  });

  it('keeps @media and @layer wrappers, and excludes across them', () => {
    const out = build(
      group('CSSLayerBlockRule', { name: 'base' }, [rule('.brand', { 'column-rule-color': '#0d6efd !important' })]),
      group('CSSMediaRule', { media: { mediaText: '(min-width: 600px)' } }, [
        rule('.a, .b::before', { 'column-rule-color': 'red !important' }),
      ]),
      group('CSSMediaRule', { media: { mediaText: 'print' } }, [
        group('CSSLayerBlockRule', { name: 'utils' }, [rule('.c::after, .d ::marker', pending(['column-rule-color'], true))]),
      ]),
    );
    const not = ':not(:where(.c, .d *))';
    expect(out).toEqual([
      `@layer base{.brand${not}{column-rule-color:#e8590c!important;}}`,
      `@media (min-width: 600px){.a${not}, .b${not}::before{column-rule-color:red!important;}}`,
    ]);
  });

  it('accumulates every later unreadable selector, and only those after each override', () => {
    const out = build(
      rule('.one', { 'background-color': '#0d6efd' }),
      rule('.x', pending(['background-color'])),
      rule('.two', { 'background-color': '#0d6efd' }),
      rule('.y', pending(['background-color'])),
    );
    expect(out).toEqual(['.one:not(:where(.x,.y)){background-color:#e8590c;}', '.two:not(:where(.y)){background-color:#e8590c;}']);
  });

  it('splits a rule whose properties need different exclusions', () => {
    const out = build(
      rule('.brand', { color: '#0d6efd', 'outline-color': '#0d6efd' }),
      rule('.utility', pending(['outline-color'])),
    );
    expect(out).toEqual(['.brand{color:#e8590c;}', '.brand:not(:where(.utility)){outline-color:#e8590c;}']);
  });

  it('drops earlier overrides when the unreadable selector is relative (nesting, @scope)', () => {
    const nested = build(
      rule('.brand', { 'border-top-color': '#0d6efd', color: '#0d6efd' }),
      rule('.card', {}, [rule('& .title', pending(['border-top-color']))]),
      rule('.late', { 'border-top-color': '#0d6efd' }),
    );
    expect(nested).toEqual(['.brand{color:#e8590c;}', '.late{border-top-color:#e8590c;}']);
    const scoped = build(
      rule('.brand', { 'fill': '#0d6efd' }),
      group('CSSScopeRule', { start: '.card' }, [rule(':scope > svg', pending(['fill']))]),
    );
    expect(scoped).toEqual([]);
  });

  it('treats logical and physical border sides as one property', () => {
    const out = build(
      rule('.brand', { 'border-block-end-color': '#0d6efd' }),
      rule('.reset', { 'border-bottom-color': 'red' }),
      rule('.utility', pending(['border-left-color'])),
    );
    expect(out).toEqual([
      '.brand:not(:where(.utility)){border-block-end-color:#e8590c;}',
      '.reset:not(:where(.utility)){border-bottom-color:red;}',
    ]);
  });

  it('does nothing for unreadable declarations before any override', () => {
    const out = build(rule('.utility', pending(['border-top-color'])), rule('.brand', { 'border-top-color': '#0d6efd' }));
    expect(out).toEqual(['.brand{border-top-color:#e8590c;}']);
  });

  it('bounds the exclusion list: an override that would need a huge one is dropped', () => {
    const many = Array.from({ length: 2000 }, (_, index) => rule(`.u${index}`, pending(['outline-color'])));
    expect(build(rule('.brand', { 'outline-color': '#0d6efd', color: '#0d6efd' }), ...many)).toEqual(['.brand{color:#e8590c;}']);
  });
});
