import { describe, expect, it } from 'vitest';
import { parseColor, toHex, type Oklch } from './color.js';
import { parseVariableValue, serializeValue, type ParsedValue } from './css-value.js';

function must(value: string): ParsedValue {
  const parsed = parseVariableValue(value);
  if (!parsed) throw new Error(`expected ${value} to parse`);
  return parsed;
}

function color(input: string): Oklch {
  const parsed = parseColor(input);
  if (!parsed) throw new Error(`expected ${input} to parse`);
  return parsed;
}

describe('parseVariableValue', () => {
  it.each([
    ['#3b82f6', 'color', '#3b82f6'],
    ['rgb(59 130 246)', 'color', '#3b82f6'],
    ['oklch(0.628 0.2577 29.23)', 'color', '#ff0000'],
    ['222.2 47.4% 11.2%', 'hsl-channels', '#0f172a'],
    ['222.2, 47.4%, 11.2%', 'hsl-channels', '#0f172a'],
    ['222.2deg 47.4% 11.2%', 'hsl-channels', '#0f172a'],
    ['0 0% 100%', 'hsl-channels', '#ffffff'],
    ['59 130 246', 'rgb-channels', '#3b82f6'],
    ['59, 130, 246', 'rgb-channels', '#3b82f6'],
    ['59,130,246', 'rgb-channels', '#3b82f6'],
    ['0 0 0', 'rgb-channels', '#000000'],
    ['255 255 255', 'rgb-channels', '#ffffff'],
    ['0.628 0.2577 29.23', 'oklch-channels', '#ff0000'],
    ['62.8% 0.2577 29.23', 'oklch-channels', '#ff0000'],
    ['1 0.0 0', 'oklch-channels', '#ffffff'],
    ['0.145 0 0', 'oklch-channels', '#0a0a0a'],
    ['59 130 246 / 0.5', 'rgb-channels', '#3b82f680'],
  ])('reads %j as %s', (value, kind, hex) => {
    const parsed = must(value);
    expect(parsed.format.kind).toBe(kind);
    expect(toHex(parsed.color)).toBe(hex);
  });

  it.each([
    'var(--other)',
    'hsl(var(--x))',
    'calc(1 + 2) 3 4',
    '1 2',
    '1 2 3 4',
    '300 0 0',
    '-1 0 0',
    '10% 20% 30%',
    '0.5 0.1',
    'linear-gradient(red, blue)',
    '59 130 246; color: red',
    '59 130 246 !important',
    '',
  ])('skips %j', (value) => {
    expect(parseVariableValue(value)).toBeNull();
  });
});

describe('serializeValue', () => {
  const orange = color('#f97316');

  it('emits hex for full colours whatever the authored function', () => {
    expect(serializeValue(orange, must('rgb(1 2 3)').format)).toBe('#f97316');
    expect(serializeValue(orange, must('oklch(0.5 0.1 20)').format)).toBe('#f97316');
    expect(serializeValue({ ...orange, alpha: 0.5 }, must('#000').format)).toBe('#f9731680');
  });

  it('preserves bare HSL channels and their separators', () => {
    expect(serializeValue(orange, must('222.2 47.4% 11.2%').format)).toBe('24.6 95% 53.1%');
    expect(serializeValue(orange, must('222.2, 47.4%, 11.2%').format)).toBe('24.6, 95%, 53.1%');
    expect(serializeValue(orange, must('222.2deg 47.4% 11.2%').format)).toBe('24.6deg 95% 53.1%');
    expect(serializeValue(color('#fff'), must('1 2% 3%').format)).toBe('0 0% 100%');
  });

  it('preserves bare RGB channels and their separators', () => {
    expect(serializeValue(orange, must('59 130 246').format)).toBe('249 115 22');
    expect(serializeValue(orange, must('59, 130, 246').format)).toBe('249, 115, 22');
    expect(serializeValue({ ...orange, alpha: 0.5 }, must('1 2 3').format)).toBe('249 115 22 / 0.5');
  });

  it('preserves bare OKLCH channels, in gamut', () => {
    const plain = serializeValue(orange, must('0.62 0.19 259').format);
    expect(plain).toMatch(/^0\.\d+ 0\.\d+ \d+(\.\d+)?$/);
    expect(toHex(color(`oklch(${plain})`))).toBe('#f97316');
    const percent = serializeValue(orange, must('62% 0.19 259').format);
    expect(percent).toMatch(/^\d+(\.\d+)?% 0\.\d+ \d+(\.\d+)?$/);
    expect(toHex(color(`oklch(${percent})`))).toBe('#f97316');
    const wide = serializeValue({ l: 0.7, c: 0.4, h: 150, alpha: 1 }, must('0.62 0.19 259').format);
    expect(Number(wide.split(' ')[1])).toBeLessThan(0.3);
  });

  it('round-trips each channel form', () => {
    for (const value of ['24.6 95% 53.1%', '249 115 22', '249, 115, 22', '0.7049 0.1867 47.6']) {
      const parsed = must(value);
      expect(serializeValue(parsed.color, parsed.format)).toBe(value);
    }
  });

  it('only ever emits a safe character set', () => {
    const formats = ['#000', '1 2% 3%', '1deg, 2%, 3%', '1 2 3', '1, 2, 3', '0.5 0.1 20', '50% 0.1 20'];
    const odd: Oklch[] = [
      orange,
      { l: Number.NaN, c: Number.NaN, h: Number.NaN, alpha: Number.NaN },
      { l: 5, c: 1e9, h: -1e9, alpha: 0.3 },
      { l: 1e-9, c: 1e-9, h: 359.999, alpha: 1 },
    ];
    for (const format of formats) {
      for (const c of odd) {
        expect(serializeValue(c, must(format).format)).toMatch(/^[#0-9a-f.%, /deg]+$/);
      }
    }
  });
});
