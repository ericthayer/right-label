import { describe, expect, it } from 'vitest';
import { svgDataUrl } from './logo-content.js';
import { MAX_LOGO_BYTES } from './logo-src.js';
import type { ThemeSpec } from './types.js';
import { isThemeSpec } from './validate.js';
import { MAX_COLOR_LENGTH, MAX_LOGO_ALT_LENGTH, MAX_THEME_NAME_LENGTH, validateThemeSpec } from './validate-spec.js';

/** A PNG signature and IHDR chunk header: enough for the size sniff. */
function png(width: number, height: number): string {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return `data:image/png;base64,${btoa(Array.from(b, (byte) => String.fromCharCode(byte)).join(''))}`;
}

const spec = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: 1,
  name: 'Acme',
  colors: {},
  logos: {},
  ...patch,
});

const errorsOf = (value: unknown): readonly { path: string; message: string }[] => validateThemeSpec(value).errors;
const pathsOf = (value: unknown): string[] => errorsOf(value).map((error) => error.path);

describe('validateThemeSpec', () => {
  it('passes a clean spec through, typed, with no errors', () => {
    const clean: ThemeSpec = {
      version: 1,
      name: 'Acme',
      colors: { primary: '#0a7cff', secondary: 'rgb(10 20 30)', accent: 'oklch(0.7 0.15 150)', surface: 'white', text: 'hsl(0 0% 10%)' },
      logos: {
        header: { src: png(120, 32), alt: 'Acme' },
        favicon: { src: '/favicon.svg' },
        other: { src: 'https://cdn.example.com/a.png' },
      },
    };
    const result = validateThemeSpec(clean);
    expect(result).toEqual({ ok: true, spec: clean, errors: [] });
    expect(result.ok && result.spec).toBe(clean);
  });

  it('round-trips through JSON, as a request body would', () => {
    const body = JSON.stringify(spec({ colors: { primary: '#123456' }, logos: { header: { src: png(10, 10) } } }));
    expect(validateThemeSpec(JSON.parse(body)).ok).toBe(true);
  });

  it.each([null, undefined, 'theme', 42, [], [spec()]])('rejects %j as a whole, at the root path', (value) => {
    expect(validateThemeSpec(value)).toEqual({
      ok: false,
      errors: [{ path: '', message: 'A theme must be a JSON object with version, name, colors and logos.' }],
    });
  });

  it('reports every structural problem at once, each with its path', () => {
    expect(pathsOf({ version: 2, colors: [], logos: 'x' })).toEqual(['version', 'name', 'colors', 'logos']);
    expect(pathsOf({})).toEqual(['version', 'name', 'colors', 'logos']);
  });

  it('checks the name: string, length, no control characters', () => {
    expect(errorsOf(spec({ name: 5 }))).toEqual([{ path: 'name', message: 'The theme name must be a string.' }]);
    expect(errorsOf(spec({ name: 'x'.repeat(MAX_THEME_NAME_LENGTH) }))).toEqual([]);
    expect(errorsOf(spec({ name: 'x'.repeat(MAX_THEME_NAME_LENGTH + 1) }))).toEqual([
      { path: 'name', message: `The theme name is longer than ${String(MAX_THEME_NAME_LENGTH)} characters.` },
    ]);
    expect(pathsOf(spec({ name: 'a\nb' }))).toEqual(['name']);
    expect(errorsOf(spec({ name: '' }))).toEqual([]);
  });

  it('accepts every colour syntax core reads', () => {
    for (const color of ['#abc', '#aabbccdd', 'rgb(1, 2, 3)', 'hsla(10 50% 50% / 0.5)', 'hwb(10 10% 10%)', 'oklab(0.5 0.1 0.1)', 'color(srgb 1 0 0)', 'RebeccaPurple', 'transparent', '  #0a7cff  ']) {
      expect(errorsOf(spec({ colors: { primary: color } })), color).toEqual([]);
    }
  });

  it('rejects colours core cannot read, so a stored theme never silently does nothing', () => {
    for (const color of ['var(--brand)', 'color-mix(in srgb, red, blue)', 'currentColor', 'not-a-colour', '', '#12345', 'red; background: url(x)']) {
      const errors = errorsOf(spec({ colors: { primary: color } }));
      expect(errors, color).toHaveLength(1);
      expect(errors[0]?.path).toBe('colors.primary');
      expect(errors[0]?.message).toMatch(/is not a colour Right Label can read/);
    }
  });

  it('rejects unknown roles, non-string and overlong colours', () => {
    expect(errorsOf(spec({ colors: { font: '#000' } }))).toEqual([
      { path: 'colors.font', message: 'Unknown colour role "font"; expected one of: primary, secondary, accent, surface, text.' },
    ]);
    expect(errorsOf(spec({ colors: { text: 0 } }))).toEqual([{ path: 'colors.text', message: 'The colour must be a string.' }]);
    expect(errorsOf(spec({ colors: { text: `#000${' '.repeat(MAX_COLOR_LENGTH)}` } }))).toEqual([
      { path: 'colors.text', message: `The colour is longer than ${String(MAX_COLOR_LENGTH)} characters.` },
    ]);
  });

  it('reports each logo problem with its path', () => {
    expect(
      errorsOf(spec({ logos: { header: { src: 'javascript:alert(1)' }, favicon: { src: svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>') } } })),
    ).toEqual([
      { path: 'logos.header.src', message: 'Logo URLs must use https: (got javascript:).' },
      { path: 'logos.favicon.src', message: 'Not allowed in a logo SVG: <script>.' },
    ]);
  });

  it('enforces the logo policy: http dropped, size and dimension limits, real image content', () => {
    expect(errorsOf(spec({ logos: { header: { src: 'http://cdn.example.com/a.png' } } }))).toEqual([
      { path: 'logos.header.src', message: 'Logo URLs must use https: (got http:).' },
    ]);
    expect(errorsOf(spec({ logos: { header: { src: png(4096, 32) } } }))).toEqual([
      { path: 'logos.header.src', message: 'The logo is 4096 × 32 px; the limit is 2048 × 2048 px.' },
    ]);
    const big = svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${'M0 0'.repeat(MAX_LOGO_BYTES / 4)}"/></svg>`);
    expect(errorsOf(spec({ logos: { header: { src: big } } }))[0]?.message).toMatch(/the limit is 256 KB/);
    expect(errorsOf(spec({ logos: { header: { src: 'data:image/png;base64,PGh0bWw+' } } }))).toEqual([
      { path: 'logos.header.src', message: 'The logo is not a valid PNG image.' },
    ]);
  });

  it('checks the shape of each logo', () => {
    expect(errorsOf(spec({ logos: { footer: { src: '/a.png' } } }))).toEqual([
      { path: 'logos.footer', message: 'Unknown logo slot "footer"; expected one of: header, favicon, other.' },
    ]);
    expect(errorsOf(spec({ logos: { header: '/a.png' } }))).toEqual([{ path: 'logos.header', message: 'A logo must be an object with a src.' }]);
    expect(errorsOf(spec({ logos: { header: {} } }))).toEqual([{ path: 'logos.header.src', message: 'The logo has no src.' }]);
    expect(errorsOf(spec({ logos: { header: { src: 7 } } }))).toEqual([
      { path: 'logos.header.src', message: 'The logo source must be a string.' },
    ]);
    expect(errorsOf(spec({ logos: { header: { src: '/a.png', alt: 5 } } }))).toEqual([
      { path: 'logos.header.alt', message: 'The logo alt text must be a string.' },
    ]);
    expect(pathsOf(spec({ logos: { header: { src: '/a.png', alt: 'x'.repeat(MAX_LOGO_ALT_LENGTH + 1) } } }))).toEqual(['logos.header.alt']);
    expect(pathsOf(spec({ logos: { header: { src: '/a.png', width: 10 } } }))).toEqual(['logos.header.width']);
  });

  it('rejects keys outside the v1 schema, including __proto__ from JSON', () => {
    expect(errorsOf(spec({ fonts: {} }))).toEqual([
      { path: 'fonts', message: 'Unknown field "fonts"; expected one of: version, name, colors, logos.' },
    ]);
    expect(pathsOf(JSON.parse('{"version":1,"name":"A","colors":{},"logos":{},"__proto__":{"x":1}}'))).toEqual(['__proto__']);
    expect(pathsOf(JSON.parse('{"version":1,"name":"A","colors":{"__proto__":"#000"},"logos":{}}'))).toEqual(['colors.__proto__']);
  });

  it('truncates long unknown keys in messages', () => {
    const message = errorsOf(spec({ ['k'.repeat(500)]: 1 }))[0]?.message ?? '';
    expect(message.length).toBeLessThan(200);
  });

  it('never passes a value that isThemeSpec rejects', () => {
    const samples: unknown[] = [
      spec(),
      spec({ version: '1' }),
      spec({ name: null }),
      spec({ colors: { primary: '#000' }, logos: { header: { src: '/a.png' } } }),
      spec({ logos: { header: { alt: 'x' } } }),
      { version: 1, name: 'A', colors: {} },
    ];
    for (const sample of samples) {
      if (validateThemeSpec(sample).ok) expect(isThemeSpec(sample)).toBe(true);
    }
  });

  it('is pure: does not touch the input', () => {
    const input = spec({ colors: { primary: '#ABC' }, logos: { header: { src: '/a.png' } } });
    const before = JSON.stringify(input);
    validateThemeSpec(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});
