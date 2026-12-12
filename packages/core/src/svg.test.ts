import { describe, expect, it } from 'vitest';
import { MAX_LOGO_BYTES } from './logo-src.js';
import { cssProblem, isSafeSvg, sanitizeSvg } from './svg.js';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (body: string, attributes = ''): string => `<svg ${NS}${attributes} viewBox="0 0 10 10">${body}</svg>`;

/** Ways an SVG logo has been used to run script or load things, and what must happen to each. */
const HOSTILE: ReadonlyArray<readonly [string, string]> = [
  ['script element', svg('<script>alert(1)</script><path d="M0 0h10"/>')],
  ['script with CDATA', svg('<script><![CDATA[alert(1)]]></script>')],
  ['onload on the root', `<svg ${NS} onload="alert(1)"><path d="M0 0"/></svg>`],
  ['handler on a child, any case', svg('<rect width="1" height="1" ONCLICK="alert(1)" onMouseOver="x()"/>')],
  ['foreignObject with HTML', svg('<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div></foreignObject>')],
  ['javascript: xlink:href on <a>', `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>`],
  ['entity-encoded javascript: href', svg('<use href="&#106;avascript:alert(1)"/>')],
  ['external use href', svg('<use href="https://evil.example/sprite.svg#logo"/>')],
  ['external use xlink:href', `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="//evil.example/x.svg#a"/></svg>`],
  ['data: svg in use', svg('<use href="data:image/svg+xml,&lt;svg onload=alert(1)&gt;"/>')],
  ['style @import', svg('<style>@import url(https://evil.example/x.css);.a{fill:red}</style>')],
  ['style external url()', svg('<style>.a{fill:url("https://evil.example/p.svg#g")}</style>')],
  ['style attribute with external url', svg('<rect style="fill:url(https://evil.example/x)" width="1" height="1"/>')],
  ['css escapes hiding url', svg('<style>.a{background:\\75rl(https://evil.example)}</style>')],
  ['iframe, embed, object', svg('<iframe src="https://evil.example"/><embed src="x"/><object data="x"/>')],
  ['set retargeting href', svg('<a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a>')],
  ['animate retargeting href', svg('<use href="#a"><animate attributeName="href" values="javascript:alert(1)"/></use>')],
  ['feImage loading a URL', svg('<filter id="f"><feImage href="https://evil.example/x.png"/></filter>')],
  ['xml-stylesheet instruction', `<?xml-stylesheet href="https://evil.example/x.css"?>${svg('')}`],
  ['image with external href', svg('<image href="https://evil.example/track.png" width="1" height="1"/>')],
  ['image with svg data href', svg('<image href="data:image/svg+xml;base64,PHN2Zz4=" width="1" height="1"/>')],
  ['xml:base rebasing fragments', svg('<g xml:base="https://evil.example/"><use href="#a"/></g>')],
];

describe('sanitizeSvg: hostile corpus', () => {
  it.each(HOSTILE)('%s: is removed, the output re-checks clean and keeps no active content', (_name, input) => {
    expect(isSafeSvg(input).ok).toBe(false);
    const result = sanitizeSvg(input);
    expect(result.ok).toBe(true);
    expect(result.removed.length).toBeGreaterThan(0);
    expect(isSafeSvg(result.svg)).toEqual({ ok: true, problems: [] });
    expect(result.svg).not.toMatch(/<script|onload|onclick|onmouseover|foreignObject|javascript:|evil\.example|@import|<iframe|<embed|<object|<set|<animate|feImage|xml-stylesheet|xml:base|image\/svg/i);
  });

  it('names what it removed', () => {
    const result = sanitizeSvg(svg('<script>x</script><rect onload="x" width="1"/><use href="https://e.test/a#b"/>'));
    expect(result.removed).toEqual(['<script>', 'onload attribute', 'external href on <use>']);
  });

  it('rejects entity declarations outright (XXE, billion laughs)', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${svg('<text>&x;</text>')}`;
    const laughs = `<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]>${svg('<text>&b;</text>')}`;
    for (const input of [xxe, laughs]) {
      expect(sanitizeSvg(input)).toMatchObject({ ok: false, svg: '' });
      expect(isSafeSvg(input).ok).toBe(false);
    }
    // An undeclared entity is not well-formed without a DTD.
    expect(sanitizeSvg(svg('<text>&nbsp;</text>')).ok).toBe(false);
  });

  it('drops a plain DOCTYPE, comments and the XML declaration', () => {
    const input = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<!-- Generator: Illustrator -->\n${svg('<path d="M0 0"/>')}`;
    const result = sanitizeSvg(input);
    expect(result).toMatchObject({ ok: true, removed: ['DOCTYPE'] });
    expect(result.svg).toBe(`<svg ${NS} viewBox="0 0 10 10"><path d="M0 0"/></svg>`);
  });

  it('rejects files over the size limit, non-SVG roots and malformed XML', () => {
    const huge = svg(`<path d="${'M0 0'.repeat(MAX_LOGO_BYTES / 4)}"/>`);
    expect(sanitizeSvg(huge).problems).toEqual(['The SVG is larger than 256 KB.']);
    expect(sanitizeSvg('<html><body/></html>').ok).toBe(false);
    expect(sanitizeSvg('<svg xmlns="http://www.w3.org/1999/xhtml"/>').ok).toBe(false);
    for (const bad of ['<svg><g></svg>', '<svg', '<svg a=1/>', '<svg a="1" a="2"/>', `${svg('')}<svg/>`, 'text<svg/>', '<svg/><!ENTITY x "y">']) {
      expect(sanitizeSvg(bad).ok, bad).toBe(false);
    }
  });

  it('caps nesting depth', () => {
    expect(sanitizeSvg(`<svg>${'<g>'.repeat(300)}${'</g>'.repeat(300)}</svg>`).problems).toEqual(['The SVG is too complex.']);
  });
});

describe('sanitizeSvg: real logos survive', () => {
  it('keeps shapes, gradients, fragment refs, text, filters and class styles', () => {
    const input = svg(
      '<defs><linearGradient id="g"><stop offset="0" stop-color="#e11d48"/></linearGradient>' +
        '<filter id="s"><feGaussianBlur stdDeviation="1"/></filter><path id="p" d="M0 0L5 5"/></defs>' +
        '<style>.a{fill:url(#g)} @media (prefers-color-scheme: dark){.a>path{fill:#fff}}</style>' +
        '<g class="a" filter="url(#s)" clip-path="url(&quot;#c&quot;)"><use href="#p"/><text x="1" y="9">Acme &amp; Co</text></g>',
      ' role="img" aria-label="Acme"',
    );
    expect(sanitizeSvg(input)).toMatchObject({ ok: true, removed: [] });
    expect(isSafeSvg(input).ok).toBe(true);
    expect(sanitizeSvg(input).svg).toContain('.a&gt;path');
  });

  it('turns xlink:href into href, and strips editor namespaces', () => {
    const input =
      `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1.3">` +
      '<inkscape:grid/><use xlink:href="#a"/><image xlink:href="data:image/png;base64,iVBORw0KGgo=" width="1" height="1"/></svg>';
    const result = sanitizeSvg(input);
    expect(result.removed).toEqual(['xmlns:inkscape attribute', 'inkscape:version attribute', '<inkscape:grid>']);
    expect(result.svg).toBe(`<svg ${NS}><use href="#a"/><image href="data:image/png;base64,iVBORw0KGgo=" width="1" height="1"/></svg>`);
  });

  it('unwraps <a>, keeping what it wrapped', () => {
    expect(sanitizeSvg(svg('<a href="https://acme.test"><circle r="1"/></a>')).svg).toBe(`<svg ${NS} viewBox="0 0 10 10"><circle r="1"/></svg>`);
  });

  it('is idempotent and its output is canonical', () => {
    const once = sanitizeSvg(`<svg ${NS} width='10'><text>a &lt; b &#x41;</text><style><![CDATA[.a{fill:red}]]></style></svg>`);
    expect(once.svg).toBe(`<svg ${NS} width="10"><text>a &lt; b A</text><style>.a{fill:red}</style></svg>`);
    expect(sanitizeSvg(once.svg).svg).toBe(once.svg);
  });
});

describe('cssProblem', () => {
  it('allows fragment url() and plain declarations, rejects the rest', () => {
    expect(cssProblem('.a{fill:url(#g);stroke:#000}@keyframes k{to{opacity:0}}')).toBeNull();
    expect(cssProblem('@import "x.css";')).toBe('@import');
    expect(cssProblem('@font-face{src:url(#x)}')).toBe('@font-face');
    expect(cssProblem('a{b:url( "data:x")}')).toBe('external url()');
    expect(cssProblem('a{b:image-set("https://e.test/x" 1x)}')).toBe('image-set');
    expect(cssProblem('a{b:expression(alert(1))}')).toBe('expression');
    expect(cssProblem('a{b:u\\72l(x)}')).toBe('CSS escapes');
  });
});
