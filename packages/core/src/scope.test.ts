import { describe, expect, it } from 'vitest';
import { compileTheme } from './compile.js';
import { isSafeScope } from './scope.js';
import type { ThemeSpec, TokenMap } from './types.js';

describe('isSafeScope: escaped selectors', () => {
  it.each([
    String.raw`.md\:h-8`,
    String.raw`.dark\:bg-x`,
    String.raw`.w-\[100px\]`,
    String.raw`.bg-\[\#fff\]`,
    String.raw`.h-1\.5`,
    String.raw`.group\/item`,
    String.raw`.\!mt-0`,
    String.raw`.\@container`,
    String.raw`.\31 0`,
    String.raw`.a\7b`,
    String.raw`.a\00007b b`,
    String.raw`.content-\[\'x\'\]`,
    String.raw`.a\(b`,
    String.raw`[data-x="a\"b"]`,
    String.raw`.\[\&\>p\]\:mt-0 > p`,
    String.raw`.a\/\*b`,
    String.raw`.a\\`,
  ])('accepts %s', (selector) => {
    expect(isSafeScope(selector)).toBe(true);
  });

  it.each([
    ['trailing backslash', 'a\\'],
    ['trailing backslash after an escaped backslash', 'a\\\\\\'],
    ['escaped newline', 'a\\\nb'],
    ['escaped carriage return', 'a\\\rb'],
    ['escaped tab', 'a\\\tb'],
    ['escaped line separator', 'a\\\u2028b'],
    ['newline ending a hex escape', '.a\\7b\n{}'],
    ['literal brace after a hex escape', String.raw`.a\7b {`],
    ['literal brace after an escaped backslash', String.raw`.a\\{`],
    ['raw brace behind a backslash', String.raw`.a\{b`],
    ['raw closing brace behind a backslash', String.raw`.a\}b`],
    ['raw semicolon behind a backslash', String.raw`.a\;b`],
    ['raw < behind a backslash', String.raw`.a\</style>`],
    ['comment opened after an escaped backslash', String.raw`.a\\/*`],
    ['comment whose star is not escaped by a hex escape', String.raw`.a\2f /*`],
    ['at-rule after an escaped backslash', String.raw`\\@import url(x)`],
    ['escaped quote leaving a string open', String.raw`[a="b\"]`],
    ['escaped quote that does not close a string', String.raw`[a="b\"] , "`],
    ['escaped bracket leaving a bracket open', String.raw`[a\]`],
    ['escaped paren leaving a paren open', String.raw`:not(a\)`],
    ['escaped opener cannot balance a real closer', String.raw`a\(b)`],
    ['seven hex digits do not swallow the brace', String.raw`.a\0000007{`],
  ])('rejects %s', (_label, selector) => {
    expect(isSafeScope(selector)).toBe(false);
  });

  it('still rejects the unescaped forms', () => {
    for (const bad of ['a{', 'a}', 'a;b', 'a<b', '@media x', 'a/*b', 'a*/b', 'a\nb', 'a"b', 'a(b', 'a]b', '', ' ']) {
      expect(isSafeScope(bad)).toBe(false);
    }
    expect(isSafeScope('a'.repeat(513))).toBe(false);
  });
});

describe('compileTheme with escaped scopes', () => {
  const spec: ThemeSpec = { version: 1, name: 't', colors: { primary: '#ff0000' }, logos: {} };
  const map = (scope: string): TokenMap => ({
    version: 1,
    pinned: true,
    roles: { primary: { source: '#0000ff', variables: [{ name: '--p', scope, value: '#0000ff' }], literals: [] } },
    logoSlots: [],
  });

  it('keeps a Tailwind-style escaped scope verbatim', () => {
    expect(compileTheme(spec, map(String.raw`.dark\:theme`)).css).toBe(
      `${String.raw`.dark\:theme`} {\n  --p: #ff0000;\n}\n`,
    );
  });

  it('drops a scope that abuses an escape', () => {
    expect(compileTheme(spec, map('a\\')).css).toBe('');
    expect(compileTheme(spec, map(String.raw`a\\{} body{color:red} b`)).css).toBe('');
  });
});
