/**
 * Selector-list surgery for the override sheet. Works on browser-serialised
 * selector text only, and only ever splits it or wraps parts of it in
 * `:not(:where(…))`, so it adds no specificity and no new selector syntax.
 */
import { stringEnd } from './rewrite.js';

/**
 * Splits a selector list at its top-level commas. Each complex selector comes
 * back as `[element part, pseudo-element part]`, cut at the first top-level
 * `::` (pseudo-elements always come last).
 */
export function selectorParts(selector: string): Array<[string, string]> {
  const parts: Array<[string, string]> = [];
  let depth = 0;
  let start = 0;
  let cut = -1;
  for (let i = 0; i <= selector.length; i++) {
    const ch = selector[i];
    if (ch === '\\') i++;
    else if (ch === '"' || ch === "'") i = stringEnd(selector, i) - 1;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (depth !== 0) continue;
    else if (ch === ':' && selector[i + 1] === ':') {
      if (cut < 0) cut = i;
      i++;
    } else if (ch === ',' || ch === undefined) {
      const end = cut < 0 ? i : cut;
      parts.push([selector.slice(start, end), selector.slice(end, i)]);
      start = i + 1;
      cut = -1;
    }
  }
  return parts;
}

/**
 * The elements a selector list may style, as a selector list without
 * pseudo-elements: `.a::before, .b ::after` → `.a,.b *`. Never narrower
 * than the original.
 */
export function originatingElements(selector: string): string {
  return selectorParts(selector)
    .map(([element]) => (/^\s*$|[\s>+~]$/.test(element) ? `${element}*` : element))
    .join(',');
}

/**
 * `selector` restricted to elements that match none of `excluded`, with its
 * own specificity: `.a::before, .b` → `.a:not(:where(X))::before,.b:not(:where(X))`.
 */
export function excluding(selector: string, excluded: string): string {
  return selectorParts(selector)
    .map(([element, pseudo]) => `${element}:not(:where(${excluded}))${pseudo}`)
    .join(',');
}
