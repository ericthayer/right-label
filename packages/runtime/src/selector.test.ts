import { describe, expect, it } from 'vitest';
import { excluding, originatingElements, selectorParts } from './selector.js';

describe('selectorParts', () => {
  it('splits at top-level commas and cuts at the pseudo-element', () => {
    expect(selectorParts('.a, .b::before, .c ::after')).toEqual([
      ['.a', ''],
      [' .b', '::before'],
      [' .c ', '::after'],
    ]);
  });

  it('ignores commas and colons inside parentheses, attributes, strings and escapes', () => {
    expect(selectorParts(':is(.a, .b)::part(x), [title="a,b::c"], .md\\:flex, .x\\,y')).toEqual([
      [':is(.a, .b)', '::part(x)'],
      [' [title="a,b::c"]', ''],
      [' .md\\:flex', ''],
      [' .x\\,y', ''],
    ]);
  });
});

describe('originatingElements', () => {
  it('never narrows: a bare pseudo-element styles any element', () => {
    expect(originatingElements('.a::before, .b ::after, ::selection, a > ::marker')).toBe('.a, .b *, *, a > *');
  });
});

describe('excluding', () => {
  it('adds the exclusion to every complex selector, before its pseudo-element', () => {
    expect(excluding('.a, .b::before, &:hover', '.x')).toBe('.a:not(:where(.x)), .b:not(:where(.x))::before, &:hover:not(:where(.x))');
  });
});
