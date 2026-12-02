/** CSS colour string parser. Internal to core; exposed as `parseColor` in `color.ts`. */
import type { Oklch } from './color.js';
import {
  clamp,
  hslToSrgb,
  hwbToSrgb,
  linearSrgbToOklch,
  normalizeHue,
  oklabToOklch,
  srgbToOklch,
} from './color-space.js';
import { NAMED_COLORS } from './named-colors.js';

/** A numeric CSS token: a finite number plus its (possibly empty) unit. */
export interface NumericToken {
  readonly value: number;
  readonly unit: string;
}

const NUMERIC = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|grad|rad|turn)?$/;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const FUNCTION = /^([a-z]+)\(([^()]*)\)$/;
const MAX_INPUT_LENGTH = 200;

/** Parses one lowercase numeric token. `none` reads as 0 when `allowNone` is set. */
export function parseNumeric(token: string, allowNone = false): NumericToken | null {
  if (allowNone && token === 'none') return { value: 0, unit: '' };
  const match = NUMERIC.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? { value, unit: match[2] ?? '' } : null;
}

/** Number or percentage, where 100% equals `percentReference`. Rejects angle units. */
function scalar(token: NumericToken, percentReference: number): number | null {
  if (token.unit === '') return token.value;
  if (token.unit === '%') return (token.value / 100) * percentReference;
  return null;
}

/** Hue in degrees from a bare number or an angle. Rejects percentages. */
export function angle(token: NumericToken): number | null {
  switch (token.unit) {
    case '':
    case 'deg':
      return token.value;
    case 'grad':
      return token.value * 0.9;
    case 'rad':
      return (token.value * 180) / Math.PI;
    case 'turn':
      return token.value * 360;
    default:
      return null;
  }
}

function parseHex(digits: string): Oklch {
  const full = digits.length <= 4 ? [...digits].map((d) => d + d).join('') : digits;
  const byte = (index: number): number => Number.parseInt(full.slice(index, index + 2), 16) / 255;
  const alpha = full.length === 8 ? byte(6) : 1;
  return srgbToOklch({ r: byte(0), g: byte(2), b: byte(4) }, alpha);
}

interface FunctionArgs {
  readonly channels: readonly [NumericToken, NumericToken, NumericToken];
  readonly alpha: number;
}

function parseAlpha(token: string | undefined, allowNone: boolean): number | null {
  if (token === undefined) return 1;
  const numeric = parseNumeric(token, allowNone);
  const value = numeric ? scalar(numeric, 1) : null;
  return value === null ? null : clamp(value, 0, 1);
}

/** Splits `a, b, c[, alpha]` (when `legacyAllowed`) or `a b c [/ alpha]` into tokens. */
function parseArgs(body: string, legacyAllowed: boolean): FunctionArgs | null {
  let parts: string[];
  let alphaToken: string | undefined;
  const legacy = body.includes(',');
  if (legacy) {
    if (!legacyAllowed || body.includes('/')) return null;
    parts = body.split(',').map((part) => part.trim());
    if (parts.length === 4) alphaToken = parts.pop();
  } else {
    const [main = '', alphaPart, ...rest] = body.split('/');
    if (rest.length > 0) return null;
    parts = main.trim().split(/\s+/);
    if (alphaPart !== undefined) alphaToken = alphaPart.trim();
  }
  if (parts.length !== 3) return null;
  const [a, b, c] = parts.map((part) => parseNumeric(part, !legacy));
  const alpha = parseAlpha(alphaToken, !legacy);
  if (!a || !b || !c || alpha === null) return null;
  return { channels: [a, b, c], alpha };
}

function parseFunction(name: string, body: string): Oklch | null {
  let space = '';
  let rest = body.trim();
  if (name === 'color') {
    const match = /^(srgb|srgb-linear)\s+(.*)$/.exec(rest);
    if (!match) return null;
    space = match[1] ?? '';
    rest = match[2] ?? '';
  }
  const args = parseArgs(rest, name.startsWith('rgb') || name.startsWith('hsl'));
  if (!args) return null;
  const [c0, c1, c2] = args.channels;
  const { alpha } = args;
  switch (name) {
    case 'rgb':
    case 'rgba': {
      const [r, g, b] = [scalar(c0, 255), scalar(c1, 255), scalar(c2, 255)];
      if (r === null || g === null || b === null) return null;
      const unit = (v: number): number => clamp(v / 255, 0, 1);
      return srgbToOklch({ r: unit(r), g: unit(g), b: unit(b) }, alpha);
    }
    case 'hsl':
    case 'hsla': {
      const [h, s, l] = [angle(c0), scalar(c1, 100), scalar(c2, 100)];
      if (h === null || s === null || l === null) return null;
      return srgbToOklch(hslToSrgb(h, clamp(s / 100, 0, 1), clamp(l / 100, 0, 1)), alpha);
    }
    case 'hwb': {
      const [h, w, k] = [angle(c0), scalar(c1, 100), scalar(c2, 100)];
      if (h === null || w === null || k === null) return null;
      return srgbToOklch(hwbToSrgb(h, clamp(w / 100, 0, 1), clamp(k / 100, 0, 1)), alpha);
    }
    case 'oklch': {
      const [l, c, h] = [scalar(c0, 1), scalar(c1, 0.4), angle(c2)];
      if (l === null || c === null || h === null) return null;
      return { l: clamp(l, 0, 1), c: Math.max(0, c), h: normalizeHue(h), alpha };
    }
    case 'oklab': {
      const [l, a, b] = [scalar(c0, 1), scalar(c1, 0.4), scalar(c2, 0.4)];
      if (l === null || a === null || b === null) return null;
      return oklabToOklch(l, a, b, alpha);
    }
    case 'color': {
      const [r, g, b] = [scalar(c0, 1), scalar(c1, 1), scalar(c2, 1)];
      if (r === null || g === null || b === null) return null;
      const rgb = { r: clamp(r, 0, 1), g: clamp(g, 0, 1), b: clamp(b, 0, 1) };
      return space === 'srgb' ? srgbToOklch(rgb, alpha) : linearSrgbToOklch(rgb, alpha);
    }
    default:
      return null;
  }
}

/** See `parseColor` in `color.ts`. */
export function parseCssColor(input: string): Oklch | null {
  if (typeof input !== 'string' || input.length > MAX_INPUT_LENGTH) return null;
  const text = input.trim().toLowerCase();
  const hex = HEX.exec(text);
  if (hex) return parseHex(hex[1] ?? '');
  if (text === 'transparent') return { l: 0, c: 0, h: 0, alpha: 0 };
  const named = NAMED_COLORS.get(text);
  if (named !== undefined) return parseHex(named);
  const fn = FUNCTION.exec(text);
  return fn ? parseFunction(fn[1] ?? '', fn[2] ?? '') : null;
}
