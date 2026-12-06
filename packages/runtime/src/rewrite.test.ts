import { describe, expect, it } from 'vitest';
import { mapColor, rewriteValue } from './rewrite.js';

const literals = { '#2563eb': '#e11d48', '#1d4ed8': '#be123c', '#ffffff': '#fff7ed' };

describe('mapColor', () => {
  it('maps any spelling of a mapped colour', () => {
    expect(mapColor('#2563EB', literals)).toBe('#e11d48');
    expect(mapColor('rgb(37, 99, 235)', literals)).toBe('#e11d48');
    expect(mapColor('rgb(37 99 235)', literals)).toBe('#e11d48');
    expect(mapColor('white', literals)).toBe('#fff7ed');
  });

  it('keeps the exact alpha of a translucent token', () => {
    expect(mapColor('rgba(37, 99, 235, 0.4)', literals)).toBe('rgb(225 29 72 / 0.4)');
    expect(mapColor('#2563eb80', literals)).toBe('rgb(225 29 72 / 0.502)');
  });

  it('prefers an exact translucent entry over the opaque one', () => {
    expect(mapColor('#2563eb80', { ...literals, '#2563eb80': '#00ff0080' })).toBe('rgb(0 255 0 / 0.502)');
  });

  it('ignores unmapped, transparent and unparseable tokens', () => {
    expect(mapColor('#dc2626', literals)).toBeNull();
    expect(mapColor('rgba(37, 99, 235, 0)', literals)).toBeNull();
    expect(mapColor('transparent', literals)).toBeNull();
    expect(mapColor('rgb(var(--x))', literals)).toBeNull();
    expect(mapColor('inset', literals)).toBeNull();
  });

  it('never echoes the theme side of the table', () => {
    expect(mapColor('#2563eb', { '#2563eb': 'red;} body{display:none' })).toBeNull();
    expect(mapColor('#2563eb', { '#2563eb': 'RED' })).toBe('#ff0000');
    expect(mapColor('#2563eb', JSON.parse('{"__proto__":{"#2563eb":"#000000"}}') as Record<string, string>)).toBeNull();
  });
});

describe('rewriteValue', () => {
  it('returns null when nothing is mapped', () => {
    expect(rewriteValue('rgb(220, 38, 38)', literals)).toBeNull();
    expect(rewriteValue('none', literals)).toBeNull();
    expect(rewriteValue('var(--primary)', literals)).toBeNull();
  });

  it('rewrites colour stops inside gradients and leaves the rest alone', () => {
    expect(
      rewriteValue('linear-gradient(to right, rgb(37, 99, 235) 0%, rgb(220, 38, 38) 50%, #1d4ed8 100%)', literals),
    ).toBe('linear-gradient(to right, #e11d48 0%, rgb(220, 38, 38) 50%, #be123c 100%)');
    expect(rewriteValue('radial-gradient(circle at 10% 20%, rgba(37,99,235,.25), transparent 60%)', literals)).toBe(
      'radial-gradient(circle at 10% 20%, rgb(225 29 72 / 0.25), transparent 60%)',
    );
  });

  it('rewrites every shadow of a multi-shadow value', () => {
    expect(
      rewriteValue('rgba(37, 99, 235, 0.4) 0px 4px 12px 0px, rgb(0, 0, 0) 0px 0px 0px 1px inset, #2563eb 0 0 0 3px', literals),
    ).toBe('rgb(225 29 72 / 0.4) 0px 4px 12px 0px, rgb(0, 0, 0) 0px 0px 0px 1px inset, #e11d48 0 0 0 3px');
  });

  it('skips url(), strings and var() contents', () => {
    expect(rewriteValue('url("white.png"), linear-gradient(#2563eb, #2563eb)', literals)).toBe(
      'url("white.png"), linear-gradient(#e11d48, #e11d48)',
    );
    expect(rewriteValue('url(white)', literals)).toBeNull();
    expect(rewriteValue('var(--x, #2563eb)', literals)).toBeNull();
    expect(rewriteValue('url("a)b#2563eb") , white', literals)).toBe('url("a)b#2563eb") , #fff7ed');
  });

  it('descends into color-mix() but leaves relative colours alone', () => {
    expect(rewriteValue('color-mix(in srgb, #2563eb 50%, black)', literals)).toBe(
      'color-mix(in srgb, #e11d48 50%, black)',
    );
    expect(rewriteValue('rgb(from #2563eb r g b / 50%)', literals)).toBeNull();
  });

  it('does not read numbers with units as colours', () => {
    expect(rewriteValue('0 0 0 2px #2563eb', literals)).toBe('0 0 0 2px #e11d48');
    expect(rewriteValue('1e3px 2tan red', { '#ff0000': '#00ff00' })).toBe('1e3px 2tan #00ff00');
  });

  it('gives up on absurdly long values', () => {
    expect(rewriteValue(`${'#2563eb,'.repeat(600)}`, literals)).toBeNull();
  });
});
