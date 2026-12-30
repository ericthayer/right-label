import { describe, expect, it } from 'vitest';
import { isSafeSvg, sanitizeSvg } from './svg.js';

const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`;
const RECT = '<rect width="5" height="5"/>';

/** `levels` nested definitions, each drawing the one below ten times. */
function nested(levels: number, define: (id: string, body: string) => string, refer: (id: string) => string): string {
  let body = define('a0', RECT);
  for (let i = 1; i <= levels; i++) body += define(`a${String(i)}`, refer(`a${String(i - 1)}`).repeat(10));
  return svg(`<defs>${body}</defs>${refer(`a${String(levels)}`)}`);
}
const group = (id: string, body: string): string => `<g id="${id}">${body}</g>`;
const mask = (id: string, body: string): string => `<mask id="${id}">${body}</mask>`;

const BOMBS: ReadonlyArray<readonly [string, string]> = [
  ['use', nested(6, group, (id) => `<use href="#${id}"/>`)],
  ['percent-encoded use', nested(6, group, (id) => `<use href="#%61${id.slice(1)}"/>`)],
  ['mask attribute', nested(6, mask, (id) => `<rect mask="url(#${id})"/>`)],
  ['quoted url in a style attribute', nested(6, mask, (id) => `<rect style="mask:url('#${id}')"/>`)],
  ['mask set by a class', svg(`<style>${[0, 1, 2, 3, 4, 5, 6].map((i) => `.c${String(i)}{mask:url(#a${String(i)})}`).join('')}</style>${nested(6, mask, (id) => `<rect class="${id.replace('a', 'c')}"/>`).replace(/^<svg[^>]*>|<\/svg>$/g, '')}`)],
  ['mask set by a nested rule', svg(`<style>g{rect{mask:url(#m)}}</style><mask id="m">${'<path/>'.repeat(200)}</mask><g>${RECT.repeat(200)}</g>`)],
  ['pattern fill inherited by many shapes', svg(`<pattern id="p">${RECT.repeat(200)}</pattern><g fill="url(#p)">${RECT.repeat(200)}</g>`)],
  ['mask spread with inherit', svg(`<mask id="m">${RECT.repeat(200)}</mask><g mask="url(#m)">${'<rect mask="inherit"/>'.repeat(200)}</g>`)],
];

describe('SVG reference expansion', () => {
  it.each(BOMBS)('rejects a reference bomb: %s', (_name, input) => {
    expect(input.length).toBeLessThan(20_000);
    expect(sanitizeSvg(input)).toMatchObject({ ok: false, svg: '', problems: ['The SVG repeats its own parts too many times to draw safely.'] });
    expect(isSafeSvg(input).ok).toBe(false);
  });

  it('rejects cycles, and references it cannot follow', () => {
    expect(sanitizeSvg(svg('<g id="a"><use href="#a"/></g>')).problems).toEqual(['The SVG has a reference that leads back to itself.']);
    for (const css of ['.a{--m:url(#x)} .b{mask:var(--m)}', '.a{fill:url(#x;y)}', '.a[title="}"]{fill:url(#x)}']) {
      expect(sanitizeSvg(svg(`<style>${css}</style>`)).problems).toEqual(['The SVG has url() references that cannot be checked.']);
    }
  });

  it('keeps what design tools export: shared symbols, clip paths and gradients by class', () => {
    const input = svg(
      '<defs><style>.cls-1{fill:none}.cls-2{clip-path:url(#clip-path)}.cls-3{fill:url(#g)}</style>' +
        '<clipPath id="clip-path"><rect class="cls-1" width="9" height="9"/></clipPath>' +
        '<linearGradient id="g"><stop offset="0"/><stop offset="1"/></linearGradient><symbol id="dot"><circle r="1"/></symbol></defs>' +
        `<g class="cls-2">${'<path class="cls-3" d="M0 0h1"/>'.repeat(800)}</g>${'<use href="#dot"/>'.repeat(300)}`,
    );
    expect(isSafeSvg(input)).toEqual({ ok: true, problems: [] });
  });

  it('answers quickly for input built to be slow', () => {
    const slow = [
      `${'<!DOCTYPE>'.repeat(26_000)}${svg('')}`,
      svg(`<style>.a{mask:${'url(#a) '.repeat(4000)}}</style>${'<g id="a"/>'.repeat(4000)}${'<g class="a"/>'.repeat(4000)}`),
      svg(`<g style="${'/*'.repeat(120_000)}:url(#a)"/>`),
      svg(Array.from({ length: 4000 }, (_, i) => `<g id="a${String(i)}"><use href="#a${String(i + 1)}"/></g>`).join('')),
    ];
    const start = performance.now();
    for (const input of slow) sanitizeSvg(input);
    // About 60 ms; the DOCTYPE case alone took over 4 s before.
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('accepts one DOCTYPE only', () => {
    expect(sanitizeSvg(`<!DOCTYPE svg><!DOCTYPE svg>${svg('')}`).problems).toEqual(['The SVG has more than one DOCTYPE.']);
  });
});
