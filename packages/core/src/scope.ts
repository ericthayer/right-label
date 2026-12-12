const MAX_SCOPE_LENGTH = 512;
const HEX = /^[0-9a-fA-F]$/;
/** Never allowed, escaped or not: control characters, DEL and the Unicode line separators. */
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;
/** Structural characters that may not appear outside an escape. */
const UNSAFE = /[{};<@]|\/\*|\*\//;
/**
 * Not accepted behind a single backslash either. `\{` is valid CSS, but tools
 * that scan for braces or `</style` without tokenising would misread it; the
 * hex forms (`\7b `, `\3c `) say the same thing without the raw character.
 */
const NEVER_RAW = /[{};<]/;
/** Stands in for an escape once it has been checked. Inert in every later test. */
const PLACEHOLDER = 'x';

/**
 * Replaces each CSS escape with a placeholder so the structural checks see
 * only unescaped characters. Null when an escape is malformed: a backslash
 * at the end of input, or one in front of a newline or control character.
 */
function maskEscapes(text: string): string | null {
  const chars = Array.from(text);
  let masked = '';
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? '';
    if (char !== '\\') {
      masked += char;
      continue;
    }
    const next = chars[i + 1];
    if (next === undefined || CONTROL.test(next)) return null;
    if (HEX.test(next)) {
      // `\26 `, `\00007b`: one to six hex digits, then one optional space that ends the escape.
      let digits = 1;
      while (digits < 6 && HEX.test(chars[i + 1 + digits] ?? '')) digits++;
      i += digits;
      if (chars[i + 1] === ' ') i++;
    } else {
      if (NEVER_RAW.test(next)) return null;
      i++;
    }
    masked += PLACEHOLDER;
  }
  return masked;
}

/**
 * True for selectors that are safe to write verbatim in front of `{`.
 * Rejects anything that could close the rule, start another construct or
 * swallow what follows: braces, `;`, `<`, `@`, comments, control characters,
 * newlines and unbalanced quotes, brackets or parentheses.
 *
 * CSS escapes are allowed, so `.md\:h-8`, `.w-\[100px\]` and `.\31 0` pass:
 * a backslash followed by one to six hex digits, or by any single character
 * other than a newline, a control character or a raw `{ } ; <`. An escaped
 * quote, bracket or parenthesis is an identifier character and does not
 * count toward balance.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function isSafeScope(scope: unknown): scope is string {
  if (typeof scope !== 'string') return false;
  const trimmed = scope.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_SCOPE_LENGTH || CONTROL.test(trimmed)) return false;
  const text = maskEscapes(trimmed);
  if (text === null || UNSAFE.test(text)) return false;
  const closers: string[] = [];
  let quote = '';
  for (const char of text) {
    if (quote !== '') {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') closers.push(')');
    else if (char === '[') closers.push(']');
    else if ((char === ')' || char === ']') && closers.pop() !== char) return false;
  }
  return quote === '' && closers.length === 0;
}
