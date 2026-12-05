import { describe, expect, it } from 'vitest';
import { parseCssText, parseDeclaration } from './css-text.js';

describe('parseCssText', () => {
  it('reads style rules and declarations', () => {
    const { rules } = parseCssText(':root { --primary: #0d6efd; --x: 1 2 3 } .btn{color:#FFF !important;background:red}');
    expect(rules).toEqual([
      { selector: ':root', declarations: [{ property: '--primary', value: '#0d6efd' }, { property: '--x', value: '1 2 3' }] },
      { selector: '.btn', declarations: [{ property: 'color', value: '#FFF' }, { property: 'background', value: 'red' }] },
    ]);
  });

  it('recurses into grouping rules and skips keyframes and font-face', () => {
    const css = `
      /* comment { with: braces } */
      @layer base { :root { --a: red } }
      @media (min-width: 600px) { @supports (display: grid) { .a { color: blue } } }
      @container card (min-width: 1px) { .b { fill: green } }
      @keyframes spin { from { color: red } to { color: blue } }
      @font-face { font-family: X; src: url(x.woff2) }
      @layer reset, base;
      .c { stroke: #000 }`;
    expect(parseCssText(css).rules.map((r) => r.selector)).toEqual([':root', '.a', '.b', '.c']);
  });

  it('marks rules inside non-matching conditions as inactive', () => {
    const css = '@media print { .a { color: red } } @media screen { .b { color: red } }';
    const { rules } = parseCssText(css, { isActive: (_kind, condition) => condition !== 'print' });
    expect(rules.map((r) => [r.selector, r.inactive === true])).toEqual([['.a', true], ['.b', false]]);
  });

  it('collects imports in every syntax', () => {
    const { imports } = parseCssText(`@import "a.css"; @import url(b.css) screen; @import url('c.css'); @import 'd.css' layer(x);`);
    expect(imports).toEqual(['a.css', 'b.css', 'c.css', 'd.css']);
  });

  it('handles nesting, strings and data urls', () => {
    const css = `.card { color: red; &:hover { color: blue } .title { color: green } }
      .icon { background: url("data:image/svg+xml;utf8,<svg style='a:b;c{d}'/>") ; color: #111 }
      a[title="x;y{z}"] { color: #222 }`;
    const { rules } = parseCssText(css);
    expect(rules.map((r) => r.selector).sort()).toEqual(['.card', '.card .title', '.card:hover', '.icon', 'a[title="x;y{z}"]'].sort());
    expect(rules.find((r) => r.selector === '.icon')?.declarations.map((d) => d.property)).toEqual(['background', 'color']);
  });

  it('never throws on malformed input', () => {
    for (const css of ['', '}}}}', '.a { color: red', '{{{{', '.a { : ; ;; color }', '@media { .a { color: red }', '@import;', '\\', '"', '.a{b:c}'.repeat(5000)]) {
      expect(() => parseCssText(css)).not.toThrow();
    }
    expect(parseCssText('.a { color: red').rules).toEqual([{ selector: '.a', declarations: [{ property: 'color', value: 'red' }] }]);
  });

  it('respects the rule budget', () => {
    expect(parseCssText('.a{color:red}'.repeat(100), { maxRules: 10 }).rules).toHaveLength(10);
  });
});

describe('parseDeclaration', () => {
  it('lowercases properties but keeps custom property case', () => {
    expect(parseDeclaration('COLOR: Red')).toEqual({ property: 'color', value: 'Red' });
    expect(parseDeclaration('--Brand-Color: #fff')).toEqual({ property: '--Brand-Color', value: '#fff' });
    expect(parseDeclaration('nonsense')).toBeNull();
    expect(parseDeclaration('color:')).toBeNull();
  });
});
