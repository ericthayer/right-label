/** Colour helpers shared by the page probe and the drift check. No DOM. */
import { parseColor, parseVariableValue, toHex } from '@right-label/core';

const COLOR_TOKEN =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?:[^()]|\([^()]*\))*\)/gi;
const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/;

/** Canonical hex of any CSS colour or custom-property colour value (`221 83% 53%`), or null. */
export function hexOf(value: string): string | null {
  const parsed = parseVariableValue(value);
  if (parsed) return toHex(parsed.color);
  const color = parseColor(value);
  return color ? toHex(color) : null;
}

/** Canonical hex of every colour written in a declared or computed value. */
export function colorsIn(value: string): string[] {
  const found = new Set<string>();
  const whole = hexOf(value.trim());
  if (whole) found.add(whole);
  for (const token of value.match(COLOR_TOKEN) ?? []) {
    const color = parseColor(token);
    if (color) found.add(toHex(color));
  }
  return [...found];
}

function channels(hex: string): number[] | null {
  const match = HEX.exec(hex.toLowerCase());
  if (!match) return null;
  return match.slice(1).map((part, index) => (part === undefined ? (index === 3 ? 255 : 0) : parseInt(part, 16)));
}

/**
 * True when two colours are the same to the eye: equal canonical hex, or
 * every channel within one step (authored `hsl()` channels round differently
 * from the hex they were taken from).
 */
export function sameColor(a: string, b: string): boolean {
  const left = hexOf(a);
  const right = hexOf(b);
  if (left === null || right === null) return false;
  if (left === right) return true;
  const x = channels(left);
  const y = channels(right);
  return x !== null && y !== null && x.every((value, index) => Math.abs(value - (y[index] ?? -9)) <= 1);
}

/** True when `color` is `sameColor` as any entry of `list`. */
export function includesColor(list: Iterable<string>, color: string): boolean {
  for (const entry of list) if (sameColor(entry, color)) return true;
  return false;
}

/** Same authored value, or the same colour written differently. */
export function sameValue(a: string, b: string): boolean {
  return a.trim() === b.trim() || (hexOf(a) !== null && sameColor(a, b));
}
