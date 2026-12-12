import { describe, expect, it } from 'vitest';
import { compileTheme } from './compile.js';
import { decodeDataUrl, logoSrcProblems, rasterSize, sanitizeLogoSrc, svgDataUrl } from './logo-content.js';
import { MAX_LOGO_BYTES, isLogoSrc, logoSrcProblem } from './logo-src.js';
import type { ThemeSpec, TokenMap } from './types.js';
import { validateThemeSpec } from './validate-spec.js';

/** A PNG signature and IHDR chunk header: enough for the size sniff. */
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

const base64 = (bytes: Uint8Array): string => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const png = (width: number, height: number): string => `data:image/png;base64,${base64(pngHeader(width, height))}`;

describe('logoSrcProblem (URL policy)', () => {
  it.each([
    'https://cdn.example.com/logo.svg',
    'HTTPS://cdn.example.com/logo.svg',
    '/brand/logo.png',
    'assets/logo.png',
    '../logo.png',
    'http://localhost:3000/logo.png',
    'http://app.localhost/logo.png',
    'http://127.0.0.1:8080/logo.png',
    'data:image/png;base64,AAAA',
    'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E',
    'data:image/webp;base64,AAAA',
  ])('accepts %s', (src) => {
    expect(logoSrcProblem(src)).toBeNull();
  });

  it.each([
    ['javascript:alert(1)', 'Logo URLs must use https: (got javascript:).'],
    [' javascript:alert(1)', 'The logo URL contains whitespace, control characters or backslashes.'],
    ['java\tscript:alert(1)', 'The logo URL contains whitespace, control characters or backslashes.'],
    ['http://cdn.example.com/logo.png', 'Logo URLs must use https: (got http:).'],
    ['//evil.example/logo.png', 'Logo paths must be on the same origin: protocol-relative URLs (//host/…) are not allowed.'],
    ['/\\evil.example/logo.png', 'The logo URL contains whitespace, control characters or backslashes.'],
    ['https://user:pw@cdn.example.com/x.png', 'Logo URLs must not contain a user name or password.'],
    ['blob:https://app.example/1', 'Logo URLs must use https: (got blob:).'],
    ['file:///etc/passwd', 'Logo URLs must use https: (got file:).'],
    ['data:text/html,<script>alert(1)</script>', expect.stringMatching(/^Logo data URLs must be/)],
    ['data:image/svg+xml\n,x', 'The logo data URL contains control characters.'],
    ['data:image/bmp;base64,AA', expect.stringMatching(/^Logo data URLs must be/)],
    ['', 'The logo source is empty.'],
    ['x"); background: url(https://evil.example', 'The logo URL contains whitespace, control characters or backslashes.'],
  ])('rejects %j', (src, message) => {
    expect(logoSrcProblem(src)).toEqual(message);
    expect(isLogoSrc(src)).toBe(false);
  });

  it('rejects non-strings and overlong sources', () => {
    expect(logoSrcProblem(42)).toBe('The logo source must be a string.');
    expect(logoSrcProblem(`https://e.test/${'a'.repeat(MAX_LOGO_BYTES * 3 + 1000)}`)).toMatch(/longer than/);
  });
});

describe('logo content checks', () => {
  it('reads raster sizes from the header and rejects mislabelled bytes', () => {
    expect(rasterSize(pngHeader(120, 32), 'image/png')).toEqual({ width: 120, height: 32 });
    expect(rasterSize(Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat([0x40, 1, 0x20, 0])), 'image/gif')).toEqual({ width: 320, height: 32 });
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 32, 0, 120, 3, 0, 0, 0]);
    expect(rasterSize(jpeg, 'image/jpeg')).toEqual({ width: 120, height: 32 });
    const vp8x = new Uint8Array(30);
    vp8x.set([...'RIFF\0\0\0\0WEBPVP8X'].map((c) => c.charCodeAt(0)));
    vp8x.set([119, 0, 0, 31, 0, 0], 24);
    expect(rasterSize(vp8x, 'image/webp')).toEqual({ width: 120, height: 32 });
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    expect(rasterSize(html, 'image/png')).toBeNull();
  });

  it('decodes base64 and percent-encoded data URLs', () => {
    expect(decodeDataUrl('data:image/svg+xml,%3Csvg%2F%3E')?.bytes).toEqual(new TextEncoder().encode('<svg/>'));
    expect(decodeDataUrl(svgDataUrl('<svg>é</svg>'))?.bytes).toEqual(new TextEncoder().encode('<svg>é</svg>'));
    expect(decodeDataUrl('data:image/png;base64,!!')).toBeNull();
  });

  it('accepts a real-looking logo and rejects oversize, overlarge, mislabelled and unsafe content', () => {
    expect(logoSrcProblems(png(120, 32))).toEqual([]);
    expect(logoSrcProblems(png(4096, 32))).toEqual(['The logo is 4096 × 32 px; the limit is 2048 × 2048 px.']);
    expect(logoSrcProblems(`data:image/png;base64,${base64(new TextEncoder().encode('<svg onload="alert(1)"/>'))}`)).toEqual([
      'The logo is not a valid PNG image.',
    ]);
    const huge = new Uint8Array(MAX_LOGO_BYTES + 1);
    huge.set(pngHeader(10, 10));
    expect(logoSrcProblems(`data:image/png;base64,${base64(huge)}`)).toEqual(['The logo is 257 KB; the limit is 256 KB.']);
    expect(logoSrcProblems(svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).toEqual([
      'Not allowed in a logo SVG: onload attribute.',
    ]);
    expect(logoSrcProblems('data:image/svg+xml;base64,/w==')).toEqual(['The logo SVG is not valid UTF-8 text.']);
  });

  it('sanitizeLogoSrc repairs an SVG data URL and checks everything else as is', () => {
    const result = sanitizeLogoSrc('data:image/svg+xml;charset=utf-8,%3Csvg%20onload%3D%22alert(1)%22%3E%3Cpath%20d%3D%22M0%200%22%2F%3E%3C%2Fsvg%3E');
    expect(result).toEqual({
      ok: true,
      src: svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'),
      removed: ['onload attribute'],
    });
    expect(sanitizeLogoSrc('https://cdn.example.com/a.png')).toEqual({ ok: true, src: 'https://cdn.example.com/a.png', removed: [] });
    expect(sanitizeLogoSrc('http://cdn.example.com/a.png')).toEqual({ ok: false, problems: ['Logo URLs must use https: (got http:).'] });
  });
});

const spec = (logos: ThemeSpec['logos']): ThemeSpec => ({ version: 1, name: 'T', colors: {}, logos });

describe('validateThemeSpec', () => {
  it('passes a clean spec through', () => {
    const clean = spec({ header: { src: png(120, 32), alt: 'Acme' }, favicon: { src: '/favicon.svg' } });
    expect(validateThemeSpec(clean)).toEqual({ ok: true, spec: clean });
  });

  it('reports each logo problem with its path', () => {
    const result = validateThemeSpec(
      spec({ header: { src: 'javascript:alert(1)' }, favicon: { src: svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>') } }),
    );
    expect(result).toEqual({
      ok: false,
      errors: [
        'logos.header.src: Logo URLs must use https: (got javascript:).',
        'logos.favicon.src: Not allowed in a logo SVG: <script>.',
      ],
    });
  });

  it('rejects malformed specs and non-string alt text', () => {
    expect(validateThemeSpec({ version: 1 }).ok).toBe(false);
    expect(validateThemeSpec(spec({ header: { src: '/a.png', alt: 5 as unknown as string } }))).toEqual({
      ok: false,
      errors: ['logos.header.alt: must be a string.'],
    });
  });
});

describe('compileTheme enforces the URL policy', () => {
  const map: TokenMap = {
    version: 1,
    pinned: true,
    roles: {},
    logoSlots: [
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 1, height: 1 },
      { kind: 'favicon', selector: 'link[rel=icon]', technique: 'link-icon', width: 1, height: 1 },
    ],
  };

  it('drops logos whose source is outside the policy', () => {
    expect(compileTheme(spec({ header: { src: 'http://cdn.example.com/a.png' }, favicon: { src: 'javascript:alert(1)' } }), map).logos).toEqual([]);
    expect(compileTheme(spec({ header: { src: 'https://cdn.example.com/a.png' } }), map).logos).toHaveLength(1);
  });
});
