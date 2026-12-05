import { describe, expect, it } from 'vitest';
import {
  channelTripletToCss,
  composite,
  isBrandChromatic,
  extractColors,
  hueDistance,
  inRamp,
  parseCssColor,
  parseVariableColor,
} from './color-values.js';

const hex = (value: string): string | undefined => parseVariableColor(value)?.hex;
const oklch = (value: string) => {
  const parsed = parseCssColor(value);
  if (!parsed) throw new Error(`unparseable ${value}`);
  return parsed.color;
};

describe('parseCssColor', () => {
  it('returns canonical hex for full colours', () => {
    expect(parseCssColor('#FFF')?.hex).toBe('#ffffff');
    expect(parseCssColor('rgb(13, 110, 253)')?.hex).toBe('#0d6efd');
    expect(parseCssColor('rgba(13, 110, 253, 0.5)')?.hex).toBe('#0d6efd80');
    expect(parseCssColor('rebeccapurple')?.hex).toBe('#663399');
  });

  it('rejects non-colours and fully transparent colours', () => {
    for (const value of ['', 'transparent', 'rgba(0, 0, 0, 0)', 'currentColor', 'inherit', '12px', 'var(--x)', 'x'.repeat(500)]) {
      expect(parseCssColor(value), value).toBeNull();
    }
  });
});

describe('channel triplets', () => {
  it('reads shadcn-style HSL channels', () => {
    expect(channelTripletToCss('222.2 47.4% 11.2%')).toBe('hsl(222.2 47.4% 11.2%)');
    expect(hex('0 0% 100%')).toBe('#ffffff');
    expect(hex('262.1 83.3% 57.8%')).toBe('#7c3aed');
    expect(hex('210 40% 98% / 0.5')).toBe('#f8fafc80');
  });

  it('reads RGB channels with spaces or commas', () => {
    expect(hex('59 130 246')).toBe('#3b82f6');
    expect(hex('59, 130, 246')).toBe('#3b82f6');
    expect(hex('13,110,253')).toBe('#0d6efd');
    expect(hex('0 0 0')).toBe('#000000');
    expect(hex('1 1 1')).toBe('#010101');
  });

  it('reads bare OKLCH channels', () => {
    expect(channelTripletToCss('0.62 0.19 259')).toBe('oklch(0.62 0.19 259)');
    expect(channelTripletToCss('62% 0.19 259')).toBe('oklch(62% 0.19 259)');
    expect(parseVariableColor('0.62 0.19 259')?.color.h).toBeCloseTo(259);
    expect(channelTripletToCss('1 0 0', '--white-oklch')).toBe('oklch(1 0 0)');
  });

  it('rejects values that are not colour channels', () => {
    for (const value of ['0.5rem', '1px 2px 3px', '300 400 500', '1 2', '16px', '0 1px 2px rgba(0,0,0,.1)', 'ease 0.2s', '10% 20% 30%']) {
      expect(parseVariableColor(value), value).toBeNull();
    }
  });
});

describe('extractColors', () => {
  const hexes = (value: string): string[] => extractColors(value).map((c) => c.hex);

  it('finds plain colours', () => {
    expect(hexes('#0d6efd')).toEqual(['#0d6efd']);
    expect(hexes('red')).toEqual(['#ff0000']);
    expect(hexes('1px solid #DEE2E6')).toEqual(['#dee2e6']);
  });

  it('finds colours inside gradients and shadows', () => {
    expect(hexes('linear-gradient(90deg, #0d6efd 0%, rgba(10, 88, 202, .5) 100%)')).toEqual(['#0d6efd', '#0a58ca80']);
    expect(hexes('0 0 0 0.25rem rgba(13, 110, 253, 0.5), inset 0 1px 2px #000')).toEqual(['#0d6efd80', '#000000']);
    expect(hexes('radial-gradient(circle at top, hsl(210 100% 50%), oklch(0.5 0.2 30))')).toHaveLength(2);
  });

  it('skips variables, urls, strings, keywords and transparent', () => {
    expect(hexes('var(--primary, #ff0000)')).toEqual([]);
    expect(hexes('rgb(var(--bs-primary-rgb))')).toEqual([]);
    expect(hexes('url(red.png) no-repeat, url("#ff0000.svg")')).toEqual([]);
    expect(hexes('none')).toEqual([]);
    expect(hexes('transparent')).toEqual([]);
    expect(hexes('0 0 0 1px currentColor')).toEqual([]);
    expect(hexes('2px 3em 1e3px')).toEqual([]);
  });

  it('survives junk', () => {
    expect(hexes('rgb((((')).toEqual([]);
    expect(hexes('#zzz #12 "unterminated')).toEqual([]);
    expect(hexes('x'.repeat(10000))).toEqual([]);
  });
});

describe('ramp membership', () => {
  it('measures hue distance around the circle', () => {
    expect(hueDistance(350, 10)).toBe(20);
    expect(hueDistance(10, 350)).toBe(20);
    expect(hueDistance(100, 280)).toBe(180);
  });

  it('accepts shades and tints of the same hue', () => {
    const primary = oklch('#0d6efd');
    for (const shade of ['#0b5ed7', '#0a58ca', '#86b7fe', '#cfe2ff']) expect(inRamp(oklch(shade), primary), shade).toBe(true);
  });

  it('never accepts greys, whatever their nominal hue', () => {
    const primary = oklch('#0d6efd');
    for (const grey of ['#6c757d', '#dee2e6', '#212529', '#ffffff', '#000000', '#f8f9fa']) {
      expect(inRamp(oklch(grey), primary), grey).toBe(false);
    }
  });

  it('keeps status colours of another hue out', () => {
    const primary = oklch('#0d6efd');
    for (const other of ['#dc3545', '#198754', '#ffc107', '#0dcaf0']) expect(inRamp(oklch(other), primary), other).toBe(false);
  });

  it('gives a grey source no ramp', () => {
    expect(inRamp(oklch('#5c636a'), oklch('#6c757d'))).toBe(false);
  });
});

describe('isBrandChromatic', () => {
  it('accepts brand colours and their light tints', () => {
    for (const c of ['#0d6efd', '#1976d2', '#533afd', '#ff6600', '#0f7a52', '#044a64', '#cfe2ff', '#b9b9f9', '#4b6cb7', '#8b5e3c']) {
      expect(isBrandChromatic(oklch(c)), c).toBe(true);
    }
  });

  it('rejects greys, tinted greys and near-blacks', () => {
    // Bootstrap grey, Tailwind slate 950/700/500/400, MUI blue-grey, Carbon cool grey, shadcn neutrals.
    for (const c of ['#6c757d', '#020617', '#334155', '#64748b', '#94a3b8', '#566481', '#565e71', '#171717', '#f5f5f5']) {
      expect(isBrandChromatic(oklch(c)), c).toBe(false);
    }
  });

  it('keeps tinted greys out of a chromatic ramp of the same hue', () => {
    expect(inRamp(oklch('#64748b'), oklch('#3b82f6'))).toBe(false);
    expect(inRamp(oklch('#020617'), oklch('#3b82f6'))).toBe(false);
  });
});

describe('composite', () => {
  it('judges a translucent colour by what it paints over the surface', () => {
    const slateA1 = oklch('#00005503');
    expect(isBrandChromatic(slateA1)).toBe(true);
    expect(isBrandChromatic(composite(slateA1))).toBe(false);
    expect(isBrandChromatic(composite(oklch('#0d6efd80')))).toBe(true);
    expect(composite(oklch('#0d6efd'))).toEqual(oklch('#0d6efd'));
  });

  it('uses the given backdrop', () => {
    const black = oklch('#000000');
    expect(composite(oklch('#ffffff80'), black).l).toBeCloseTo(0.5, 2);
  });
});
