/** Rewrites the colours inside one declaration value. Pure. */
import { parseColor, toHex } from '@right-label/core';

/** Host colour → themed colour, both canonical hex (`CompiledTheme.literals`). */
export type Literals = Readonly<Record<string, string>>;

const COLOR_FUNCTION = /^(rgba?|hsla?|hwb|oklch|oklab|color)$/;
/** Functions whose contents are never colours we may touch. */
const OPAQUE_FUNCTION = /^(var|env|url|attr|image-set)$/;
const TOKEN = /["']|#[0-9a-f]+|[a-z_-][\w-]*\(?|[\d.]+[\w%]*/gi;
const MAX_VALUE_LENGTH = 4000;

/** Index just past the string opened at `open`. */
export function stringEnd(text: string, open: number): number {
  const quote = text[open];
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === quote) return i + 1;
  }
  return text.length;
}

/** Index just past the `)` matching the `(` at `open`. */
function parenEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") i = stringEnd(text, i) - 1;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i + 1;
  }
  return text.length;
}

function lookup(literals: Literals, key: string): string | undefined {
  return Object.hasOwn(literals, key) ? literals[key] : undefined;
}

/**
 * Themed replacement for one colour token, or null when the token is not a
 * mapped colour. A translucent token whose opaque form is mapped keeps its
 * own alpha, written exactly (not rounded to a hex byte). The result is
 * always serialised from parsed numbers, never echoed from the theme.
 */
export function mapColor(token: string, literals: Literals): string | null {
  let color;
  try {
    color = parseColor(token);
  } catch {
    return null;
  }
  if (!color || !(color.alpha > 0)) return null;
  const exact = lookup(literals, toHex(color));
  const mapped = exact ?? lookup(literals, toHex({ ...color, alpha: 1 }));
  const target = typeof mapped === 'string' ? parseColor(mapped) : null;
  if (!target) return null;
  const alpha = exact === undefined ? color.alpha : target.alpha;
  const hex = toHex({ ...target, alpha: 1 });
  if (!(alpha < 1)) return hex;
  const channel = (at: number): number => parseInt(hex.slice(at, at + 2), 16);
  return `rgb(${channel(1)} ${channel(3)} ${channel(5)} / ${Number(alpha.toFixed(4))})`;
}

/**
 * Returns `value` with every mapped colour replaced (inside gradients and
 * shadows too), or null when nothing in it is mapped. Strings, `url()`,
 * `var()` and anything a cascade must resolve are left untouched.
 */
export function rewriteValue(value: string, literals: Literals): string | null {
  if (value.length > MAX_VALUE_LENGTH) return null;
  let out = '';
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(value); match; match = TOKEN.exec(value)) {
    const token = match[0];
    const at = match.index;
    let end = at + token.length;
    let candidate: string | null = null;
    if (token === '"' || token === "'") end = stringEnd(value, at);
    else if (token[0] === '#') candidate = token;
    else if (token.endsWith('(')) {
      const name = token.slice(0, -1).toLowerCase();
      const isColor = COLOR_FUNCTION.test(name);
      if (isColor || OPAQUE_FUNCTION.test(name)) end = parenEnd(value, end - 1);
      if (isColor) candidate = value.slice(at, end);
    } else if (/^[a-z]{3,}$/i.test(token)) candidate = token;
    const themed = candidate === null ? null : mapColor(candidate, literals);
    if (themed !== null) {
      out += value.slice(last, at) + themed;
      last = end;
    }
    TOKEN.lastIndex = end;
  }
  return last === 0 ? null : out + value.slice(last);
}
