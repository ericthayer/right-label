import { describe, expect, it } from 'vitest';
import { colorsIn, hexOf, includesColor, sameColor } from './colors.js';

describe('colorsIn', () => {
  it('finds every colour in a composite value', () => {
    expect(colorsIn('0 1px 2px rgb(29, 78, 216), inset 0 0 0 1px #fff')).toEqual(['#1d4ed8', '#ffffff']);
    expect(colorsIn('linear-gradient(90deg, hsl(221 83% 53%), oklch(0.6 0.2 260 / 50%))')).toHaveLength(2);
  });
  it('reads custom-property channel values as a whole', () => {
    const [color] = colorsIn('221 83% 53%');
    expect(sameColor(color ?? '', '#2563eb')).toBe(true);
  });
  it('ignores values without colours', () => {
    expect(colorsIn('var(--primary)')).toEqual([]);
    expect(colorsIn('1px solid')).toEqual([]);
  });
});

describe('sameColor', () => {
  it('matches across notations and one-step rounding', () => {
    expect(sameColor('#2563eb', 'rgb(37 99 235)')).toBe(true);
    expect(sameColor('#2563eb', '#2564ea')).toBe(true);
    expect(sameColor('#2563eb', '#2566eb')).toBe(false);
    expect(sameColor('#2563eb', 'nope')).toBe(false);
  });
  it('supports list membership', () => {
    expect(includesColor(['#000000', '#2563eb'], '#2563EB')).toBe(true);
    expect(includesColor([], '#2563eb')).toBe(false);
    expect(hexOf('red')).toBe('#ff0000');
  });
});
