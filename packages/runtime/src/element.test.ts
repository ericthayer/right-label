import { describe, expect, it } from 'vitest';
import { RightLabelThemeElement, defineThemeElement } from './element.js';

describe('defineThemeElement', () => {
  it('registers once and is idempotent', () => {
    defineThemeElement();
    defineThemeElement();
    expect(customElements.get('right-label-theme')).toBe(RightLabelThemeElement);
  });
});
