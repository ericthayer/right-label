import type { ContrastWarning } from '@right-label/core';
import { describe, expect, it } from 'vitest';
import { noticeCopy } from './notice.js';
import { coveragePercent, detectionOf, isImageUrl, withColor, withLogo, withoutColor } from './state.js';
import { SPEC, TOKEN_MAP } from './test-helpers.js';

describe('spec edits', () => {
  it('sets and clears a role without touching the input', () => {
    const set = withColor(SPEC, 'accent', '#00ff00');
    expect(set.colors).toEqual({ primary: '#1f3a5f', accent: '#00ff00' });
    expect(withoutColor(set, 'primary').colors).toEqual({ accent: '#00ff00' });
    expect(SPEC.colors).toEqual({ primary: '#1f3a5f' });
  });

  it('applies one logo to header and favicon', () => {
    expect(withLogo(SPEC, { src: 'data:image/png;base64,AA' }).logos).toEqual({
      header: { src: 'data:image/png;base64,AA' },
      favicon: { src: 'data:image/png;base64,AA' },
    });
  });
});

describe('what the studio shows', () => {
  it('describes detection and coverage', () => {
    expect(detectionOf(null, 'primary')).toEqual({ text: 'Not detected', mono: false });
    expect(detectionOf(TOKEN_MAP, 'accent')).toEqual({ text: '3 hard-coded colors', mono: false });
    expect(coveragePercent(TOKEN_MAP)).toBe(86);
    expect(coveragePercent({ ...TOKEN_MAP, coverage: undefined as unknown as number })).toBeNull();
  });

  it('accepts only image URLs', () => {
    expect(isImageUrl('https://a.test/l.png')).toBe(true);
    expect(isImageUrl('data:image/svg+xml,%3Csvg/%3E')).toBe(true);
    expect(isImageUrl('data:text/html,<b>')).toBe(false);
    expect(isImageUrl('javascript:alert(1)')).toBe(false);
    expect(isImageUrl('/relative.png')).toBe(false);
  });
});

describe('noticeCopy', () => {
  const warning = (patch: Partial<ContrastWarning>): ContrastWarning => ({
    role: 'primary',
    foreground: '#ffffff',
    background: '#e8590c',
    ratio: 3.46,
    required: 4.5,
    fixed: true,
    ...patch,
  });

  it('writes the design copy for a corrected on-colour', () => {
    expect(noticeCopy([warning({})], TOKEN_MAP).fixed).toEqual([
      'White button text on Primary was 3.4:1. Labels now use dark text at 5.8:1.',
    ]);
  });

  it('tells text-on-surface apart from an on-colour pair', () => {
    const copy = noticeCopy(
      [warning({ role: 'text', foreground: '#777777', background: '#ffffff', ratio: 4.48, fixed: false })],
      TOKEN_MAP,
    );
    expect(copy.unfixed).toEqual(['Text on Surface is 4.4:1; 4.5:1 is needed. Pick a lighter or darker color.']);
  });
});
