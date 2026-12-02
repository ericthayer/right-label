import { describe, expect, it } from 'vitest';
import { emptyThemeSpec, isThemeSpec } from './validate.js';

describe('isThemeSpec', () => {
  it('accepts an empty spec', () => {
    expect(isThemeSpec(emptyThemeSpec())).toBe(true);
  });

  it('accepts colours and logos for known slots', () => {
    const spec = { ...emptyThemeSpec('Acme'), colors: { primary: '#f60' }, logos: { header: { src: '/a.svg' } } };
    expect(isThemeSpec(spec)).toBe(true);
  });

  it('rejects unknown roles, wrong versions and non-objects', () => {
    expect(isThemeSpec({ ...emptyThemeSpec(), colors: { font: 'Inter' } })).toBe(false);
    expect(isThemeSpec({ ...emptyThemeSpec(), version: 2 })).toBe(false);
    expect(isThemeSpec(null)).toBe(false);
  });
});
