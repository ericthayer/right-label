import { describe, expect, it } from 'vitest';
import {
  clampToGamut,
  contrastRatio,
  ensureContrast,
  parseColor,
  remapColor,
  toHex,
  type Oklch,
} from './color.js';
import { NAMED_COLORS } from './named-colors.js';

function must(input: string): Oklch {
  const color = parseColor(input);
  if (!color) throw new Error(`expected ${input} to parse`);
  return color;
}

function hex(input: string): string {
  return toHex(must(input));
}

function expectClose(actual: Oklch, expected: Oklch, digits = 6): void {
  expect(actual.l).toBeCloseTo(expected.l, digits);
  expect(actual.c).toBeCloseTo(expected.c, digits);
  if (expected.c > 1e-6) expect(Math.cos(((actual.h - expected.h) * Math.PI) / 180)).toBeCloseTo(1, 8);
  expect(actual.alpha).toBeCloseTo(expected.alpha, digits);
}

describe('parseColor', () => {
  it('converts known sRGB values to OKLCH', () => {
    const red = must('#ff0000');
    expect(red.l).toBeCloseTo(0.628, 3);
    expect(red.c).toBeCloseTo(0.2577, 3);
    expect(red.h).toBeCloseTo(29.23, 1);
    expect(red.alpha).toBe(1);
    const blue = must('#0000ff');
    expect(blue.l).toBeCloseTo(0.452, 3);
    expect(blue.c).toBeCloseTo(0.3132, 3);
    expect(blue.h).toBeCloseTo(264.05, 1);
    const green = must('lime');
    expect(green.l).toBeCloseTo(0.8664, 3);
    expect(green.c).toBeCloseTo(0.2948, 3);
    expect(green.h).toBeCloseTo(142.5, 1);
  });

  it('gives exact greys zero chroma', () => {
    expect(must('#fff')).toMatchObject({ c: 0, h: 0 });
    expect(must('#fff').l).toBeCloseTo(1, 6);
    expect(must('#000')).toEqual({ l: 0, c: 0, h: 0, alpha: 1 });
    expect(must('#808080').c).toBe(0);
  });

  it('parses every hex length', () => {
    expect(hex('#f60')).toBe('#ff6600');
    expect(hex('#f608')).toBe('#ff660088');
    expect(hex('#FF6600')).toBe('#ff6600');
    expect(hex('#ff660080')).toBe('#ff660080');
    expect(must('#ff660080').alpha).toBeCloseTo(128 / 255, 6);
  });

  it.each([
    ['rgb(255, 102, 0)', '#ff6600'],
    ['rgba(255, 102, 0, 0.5)', '#ff660080'],
    ['rgb(255 102 0)', '#ff6600'],
    ['rgb(255 102 0 / 50%)', '#ff660080'],
    ['rgb(100% 40% 0%)', '#ff6600'],
    ['rgb(100%, 40%, 0%, 50%)', '#ff660080'],
    ['rgb(300 -5 0)', '#ff0000'],
    ['  RGB( 255 , 102 , 0 )  ', '#ff6600'],
    ['hsl(222.2 47.4% 11.2%)', '#0f172a'],
    ['hsl(222.2, 47.4%, 11.2%)', '#0f172a'],
    ['hsla(0, 100%, 50%, 0.5)', '#ff000080'],
    ['hsl(120deg 100% 25.1%)', '#008000'],
    ['hsl(0.5turn 100% 50%)', '#00ffff'],
    ['hsl(-120 100% 50%)', '#0000ff'],
    ['hwb(0 0% 0%)', '#ff0000'],
    ['hwb(120 0% 49.8%)', '#008000'],
    ['hwb(0 90% 30%)', '#bfbfbf'],
    ['hwb(0 100% 0% / 0.5)', '#ffffff80'],
    ['oklch(0.628 0.2577 29.23)', '#ff0000'],
    ['oklch(62.8% 0.2577 29.23deg / 0.5)', '#ff000080'],
    ['oklch(1 0 0)', '#ffffff'],
    ['oklch(0.5 none none)', '#636363'],
    ['oklab(0.628 0.2249 0.1258)', '#ff0000'],
    ['oklab(100% 0 0)', '#ffffff'],
    ['color(srgb 1 0.4 0)', '#ff6600'],
    ['color(srgb 100% 40% 0% / 0.5)', '#ff660080'],
    ['color(srgb-linear 1 1 1)', '#ffffff'],
    ['transparent', '#00000000'],
    ['rebeccapurple', '#663399'],
    ['CornflowerBlue', '#6495ed'],
    ['white', '#ffffff'],
  ])('parses %s', (input, expected) => {
    expect(hex(input)).toBe(expected);
  });

  it('keeps oklch() input as given, including out-of-gamut chroma', () => {
    expect(must('oklch(0.7 0.4 150)')).toEqual({ l: 0.7, c: 0.4, h: 150, alpha: 1 });
    expect(must('oklch(50% 100% 400)').c).toBeCloseTo(0.4, 10);
    expect(must('oklch(50% 100% 400)').h).toBeCloseTo(40, 10);
  });

  it.each([
    'var(--primary)',
    'color-mix(in srgb, red, blue)',
    'currentColor',
    'inherit',
    '',
    '#12',
    '#12345',
    '#gggggg',
    'rgb(1, 2)',
    'rgb(1 2 3 4)',
    'rgb(1, 2, 3 / 0.5)',
    'rgb(calc(1 + 2) 0 0)',
    'rgb(var(--x))',
    'oklch(0.5, 0.1, 20)',
    'hsl(10% 50% 50%)',
    'rgb(1e999 0 0)',
    'color(display-p3 1 0 0)',
    'red; background: url(x)',
    'red}',
    'notacolor',
    '#fff'.padEnd(500, ' '),
  ])('rejects %j', (input) => {
    expect(parseColor(input)).toBeNull();
  });

  it('has the full named colour table with valid values', () => {
    expect(NAMED_COLORS.size).toBe(148);
    for (const [name, value] of NAMED_COLORS) {
      expect(name).toMatch(/^[a-z]+$/);
      expect(value).toMatch(/^[0-9a-f]{6}$/);
    }
    expect(NAMED_COLORS.get('grey')).toBe(NAMED_COLORS.get('gray'));
  });
});

describe('toHex', () => {
  it('round-trips hex through OKLCH', () => {
    const samples = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#f97316', '#0f172a'];
    for (let i = 0; i < 200; i += 1) {
      samples.push(`#${((i * 2654435761) % 0x1000000).toString(16).padStart(6, '0')}`);
    }
    for (const sample of samples) expect(hex(sample)).toBe(sample);
    expect(hex('#12345678')).toBe('#12345678');
  });

  it('gamut-maps by reducing chroma, holding lightness and hue', () => {
    const wide: Oklch = { l: 0.7, c: 0.4, h: 150, alpha: 1 };
    const mapped = must(toHex(wide));
    expect(mapped.l).toBeCloseTo(0.7, 2);
    expect(Math.abs(mapped.h - 150)).toBeLessThan(1.5);
    expect(mapped.c).toBeLessThan(0.4);
    expect(mapped.c).toBeGreaterThan(0.15);
    expect(clampToGamut(wide).c).toBeCloseTo(mapped.c, 2);
  });

  it('handles extremes and non-finite input without throwing', () => {
    expect(toHex({ l: 1, c: 0.3, h: 20, alpha: 1 })).toBe('#ffffff');
    expect(toHex({ l: 0, c: 0.3, h: 20, alpha: 1 })).toBe('#000000');
    expect(toHex({ l: 2, c: 0, h: 0, alpha: 1 })).toBe('#ffffff');
    expect(toHex({ l: Number.NaN, c: Number.NaN, h: Number.NaN, alpha: Number.NaN })).toBe('#000000');
    expect(toHex({ l: 0.5, c: 0, h: 0, alpha: 0.999 })).toMatch(/^#[0-9a-f]{6}$/);
    expect(toHex({ l: 0.5, c: 0, h: 0, alpha: 0 })).toMatch(/^#[0-9a-f]{6}00$/);
  });
});

describe('remapColor', () => {
  const colors = ['#2563eb', '#f97316', '#16a34a', '#0f172a', '#000000', '#ffffff', '#808080', '#e11d48'];

  it('maps from onto to, for chromatic and achromatic sources', () => {
    for (const from of colors) {
      for (const to of colors) expectClose(remapColor(must(from), must(from), must(to)), must(to));
    }
  });

  it('is the identity when from equals to', () => {
    for (const anchor of colors) {
      for (const x of [...colors, '#93c5fd', '#1e3a8a80']) {
        expectClose(remapColor(must(x), must(anchor), must(anchor)), must(x));
      }
    }
  });

  it('rotates hue, scales chroma and preserves alpha', () => {
    const from = must('#2563eb');
    const to = must('#f97316');
    const hover = must('#1d4ed880');
    const out = remapColor(hover, from, to);
    expect(out.alpha).toBe(hover.alpha);
    expect(out.c).toBeCloseTo((hover.c * to.c) / from.c, 10);
    expect(out.h).toBeCloseTo((((hover.h + to.h - from.h) % 360) + 360) % 360, 8);
    expect(out.l).toBeLessThan(to.l);
  });

  it('keeps ramps ordered and fixes black and white lightness', () => {
    const ramp = ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1d4ed8', '#1e3a8a', '#172554'];
    for (const from of ['#2563eb', '#000000', '#ffffff', '#18181b']) {
      for (const to of ['#f97316', '#fde047', '#052e16', '#000000', '#ffffff']) {
        const mapped = ramp.map((c) => remapColor(must(c), must(from), must(to)).l);
        for (let i = 1; i < mapped.length; i += 1) {
          expect(mapped[i - 1]).toBeGreaterThanOrEqual(mapped[i] ?? Number.NaN);
        }
      }
    }
    const out = (c: string): Oklch => remapColor(must(c), must('#2563eb'), must('#f97316'));
    expect(out('#000').l).toBe(0);
    expect(out('#fff').l).toBeCloseTo(1, 6);
  });

  it('rebrands a black primary to orange with tinted, ordered greys', () => {
    const black = must('#000000');
    const orange = must('#f97316');
    expect(toHex(remapColor(black, black, orange))).toBe('#f97316');
    const hover = remapColor(must('#333333'), black, orange);
    expect(hover.l).toBeGreaterThan(orange.l);
    expect(hover.c).toBeGreaterThan(0.03);
    expect(hover.c).toBeLessThan(orange.c);
    expect(hover.h).toBeCloseTo(orange.h, 4);
    expect(remapColor(must('#ffffff'), black, orange).c).toBeLessThan(1e-6);
  });
});

describe('contrastRatio', () => {
  it('matches WCAG reference values', () => {
    expect(contrastRatio(must('#000'), must('#fff'))).toBeCloseTo(21, 4);
    expect(contrastRatio(must('#fff'), must('#000'))).toBeCloseTo(21, 4);
    expect(contrastRatio(must('#777'), must('#fff'))).toBeCloseTo(4.48, 2);
    expect(contrastRatio(must('#767676'), must('#fff'))).toBeCloseTo(4.54, 2);
    expect(contrastRatio(must('#f00'), must('#fff'))).toBeCloseTo(4.0, 1);
    expect(contrastRatio(must('#123456'), must('#123456'))).toBeCloseTo(1, 6);
  });

  it('ignores alpha', () => {
    expect(contrastRatio(must('#00000000'), must('#fff'))).toBeCloseTo(21, 4);
  });
});

describe('ensureContrast', () => {
  it('returns a passing foreground unchanged', () => {
    const fg = must('#000');
    expect(ensureContrast(fg, must('#fff'), 4.5)).toBe(fg);
  });

  it('meets the ratio after hex rounding, keeping hue and alpha', () => {
    const cases: [string, string][] = [
      ['#93c5fd', '#ffffff'],
      ['#1e3a8a', '#0f172a'],
      ['#f97316', '#fb923c'],
      ['#808080', '#777777'],
      ['#22c55e80', '#f0fdf4'],
    ];
    for (const [fg, bg] of cases) {
      for (const min of [3, 4.5, 7]) {
        const out = ensureContrast(must(fg), must(bg), min);
        const reachable = Math.max(contrastRatio(must('#000'), must(bg)), contrastRatio(must('#fff'), must(bg)));
        const achieved = contrastRatio(must(toHex(out)), must(bg));
        if (reachable >= min) expect(achieved).toBeGreaterThanOrEqual(min);
        else expect(achieved).toBeCloseTo(reachable, 6);
        expect(out.alpha).toBe(must(fg).alpha);
        if (out.c > 0.01) expect(out.h).toBeCloseTo(must(fg).h, 6);
        expect(out.c).toBeLessThanOrEqual(must(fg).c + 1e-12);
      }
    }
  });

  it('picks the direction that can reach the ratio', () => {
    const darkBg = must('#111827');
    expect(ensureContrast(must('#1f2937'), darkBg, 4.5).l).toBeGreaterThan(must('#1f2937').l);
    const lightBg = must('#f9fafb');
    expect(ensureContrast(must('#e5e7eb'), lightBg, 4.5).l).toBeLessThan(must('#e5e7eb').l);
  });

  it('does not overshoot far past the requested ratio', () => {
    const out = ensureContrast(must('#93c5fd'), must('#fff'), 4.5);
    expect(contrastRatio(out, must('#fff'))).toBeLessThan(4.7);
  });

  it('returns the better of black and white when the ratio is unreachable', () => {
    const grey = must('#777777');
    expect(toHex(ensureContrast(must('#808080'), grey, 7))).toBe('#000000');
    expect(toHex(ensureContrast(must('#3b82f6'), must('#555555'), 15))).toBe('#ffffff');
  });
});
