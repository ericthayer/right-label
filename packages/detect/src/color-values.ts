/** Colour value helpers on top of core's parser. Pure. */
import { clampToGamut, parseColor, toHex, type Oklch } from '@right-label/core';
import type { ParsedColor } from './model.js';

/** Below this OKLCH chroma a colour is a grey for ramp purposes: its hue is noise. */
export const MIN_RAMP_CHROMA = 0.04;
/** Maximum OKLCH hue distance, in degrees, between a role colour and its ramp. */
export const RAMP_HUE_TOLERANCE = 12;

const CACHE_LIMIT = 4000;
const cache = new Map<string, ParsedColor | null>();

/** Parses a complete CSS colour. Null for non-colours and for fully transparent colours. */
export function parseCssColor(input: string): ParsedColor | null {
  const text = input.trim().toLowerCase();
  if (text === '' || text.length > 200) return null;
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  let result: ParsedColor | null = null;
  try {
    const color = parseColor(text);
    if (color && color.alpha > 0 && [color.l, color.c, color.h].every(Number.isFinite)) {
      result = { color, hex: toHex(color) };
    }
  } catch {
    result = null;
  }
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(text, result);
  return result;
}

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`;
const SEP = String.raw`(?:\s*,\s*|\s+)`;
const TRIPLET = new RegExp(
  `^(${NUM})(%|deg)?${SEP}(${NUM})(%)?${SEP}(${NUM})(%)?(?:\\s*[/,]\\s*(${NUM}%?))?$`,
);

/**
 * Rewrites bare channels (`222.2 47.4% 11.2%`, `59 130 246`, `59, 130, 246`,
 * `0.62 0.19 259`) as a full colour string. Null when the value is not a triplet.
 */
export function channelTripletToCss(value: string, name = ''): string | null {
  const m = TRIPLET.exec(value.trim().toLowerCase());
  if (!m) return null;
  const [, a = '', aUnit = '', b = '', bUnit = '', c = '', cUnit = '', alpha] = m;
  const [x, y, z] = [Number(a), Number(b), Number(c)];
  const tail = alpha === undefined ? '' : ` / ${alpha}`;
  if (bUnit === '%' && cUnit === '%' && aUnit !== '%') return `hsl(${x} ${y}% ${z}%${tail})`;
  if (bUnit !== '' || cUnit !== '' || aUnit === 'deg') return null;
  if (aUnit === '%') return y <= 0.5 ? `oklch(${x}% ${y} ${z}${tail})` : null;
  const fractional = a.includes('.') || b.includes('.');
  const oklchShaped = x >= 0 && x <= 1 && y >= 0 && y <= 0.5 && z >= 0 && z <= 360;
  if (oklchShaped && (fractional || name.toLowerCase().includes('oklch'))) {
    return `oklch(${x} ${y} ${z}${tail})`;
  }
  const byte = (n: number): boolean => n >= 0 && n <= 255;
  if (byte(x) && byte(y) && byte(z)) return `rgb(${x} ${y} ${z}${tail})`;
  return null;
}

/**
 * The light-scheme argument of `light-dark(light, dark)`, or null when the
 * value is not one. Pages render light unless they opt into dark, so the
 * first argument is what detection compares and themes.
 */
export function lightDarkLight(value: string): string | null {
  const text = value.trim();
  if (!/^light-dark\(/i.test(text) || closingParen(text, 10) !== text.length) return null;
  let depth = 0;
  for (let i = 11; i < text.length - 1; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) return text.slice(11, i).trim();
  }
  return null;
}

/** Parses a custom property value: a full colour, a bare channel triplet or `light-dark()`. */
export function parseVariableColor(value: string, name = ''): ParsedColor | null {
  const light = lightDarkLight(value);
  if (light !== null) return parseVariableColor(light, name);
  const direct = parseCssColor(value);
  if (direct) return direct;
  if (!/^[\s\d.,%+\-/deg]+$/i.test(value)) return null;
  const css = channelTripletToCss(value, name);
  return css === null ? null : parseCssColor(css);
}

const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'oklch', 'oklab', 'color']);
/** Frequent non-colour identifiers, skipped before asking the colour parser. */
const NOT_COLORS = new Set([
  'none', 'solid', 'inset', 'to', 'top', 'right', 'bottom', 'left', 'center', 'at', 'in', 'from',
  'transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'revert', 'auto', 'important',
  'dashed', 'dotted', 'double', 'circle', 'ellipse', 'closest', 'farthest', 'srgb', 'underline',
]);

/** Index just past the `)` matching the `(` at `open`, or the string length when unbalanced. */
export function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i + 1;
  }
  return text.length;
}

/**
 * Hard-coded colours in a declaration value, including those inside gradients
 * and shadows. `var()` and `url()` contents are skipped.
 */
export function extractColors(value: string): ParsedColor[] {
  const found: ParsedColor[] = [];
  if (value.length > 4000) return found;
  const push = (text: string): void => {
    const parsed = parseCssColor(text);
    if (parsed) found.push(parsed);
  };
  let i = 0;
  while (i < value.length) {
    const ch = value[i] ?? '';
    if (ch === '"' || ch === "'") {
      const end = value.indexOf(ch, i + 1);
      i = end === -1 ? value.length : end + 1;
    } else if (ch === '#') {
      const m = /^#[0-9a-f]+/i.exec(value.slice(i, i + 10));
      if (m) push(m[0]);
      i += m ? m[0].length : 1;
    } else if (/[a-z_-]/i.test(ch)) {
      const m = /^[a-z0-9_-]+/i.exec(value.slice(i, i + 64));
      const word = (m ? m[0] : ch).toLowerCase();
      const end = i + word.length;
      if (value[end] === '(') {
        const close = closingParen(value, end);
        if (COLOR_FUNCTIONS.has(word)) push(value.slice(i, close));
        // Descend into gradients and the like; skip anything a cascade must resolve.
        i = COLOR_FUNCTIONS.has(word) || word === 'var' || word === 'url' || word === 'env' ? close : end + 1;
      } else {
        if (/^[a-z]{3,20}$/.test(word) && !NOT_COLORS.has(word)) push(word);
        i = end;
      }
    } else if (/[0-9.]/.test(ch)) {
      // Numbers with units (`2px`, `1e3`) must not be read as identifiers.
      const m = /^[0-9.]+[a-z%]*/i.exec(value.slice(i, i + 32));
      i += m ? m[0].length : 1;
    } else {
      i++;
    }
  }
  return found;
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function isChromatic(color: Oklch, min = MIN_RAMP_CHROMA): boolean {
  return color.c >= min;
}

/**
 * Share of the most chroma sRGB can show at a colour's lightness and hue
 * below which it reads as a tinted grey (Tailwind slate, MUI blue-grey,
 * Carbon cool grey sit at 0.1 to 0.32; brand colours and their light tints
 * at 0.5 and above).
 */
export const MIN_SATURATION = 0.35;
/** Near-black colours need this much chroma to read as a hue (`#020617` does not). */
const DARK_LIGHTNESS = 0.25;
const DARK_MIN_CHROMA = 0.06;

const maxChromaCache = new Map<string, number>();

/** Chroma relative to the most sRGB allows at the same lightness and hue, 0..1. */
export function saturation(color: Oklch): number {
  const key = `${color.l.toFixed(3)}|${Math.round(color.h)}`;
  let max = maxChromaCache.get(key);
  if (max === undefined) {
    max = clampToGamut({ l: color.l, c: 0.5, h: color.h, alpha: 1 }).c;
    if (maxChromaCache.size >= CACHE_LIMIT) maxChromaCache.clear();
    maxChromaCache.set(key, max);
  }
  return max > 0 ? Math.min(1, color.c / max) : 0;
}

/**
 * True when a colour reads as a hue rather than a grey: enough chroma, not a
 * near-black, and not a tinted grey. Only such colours can carry a brand
 * ramp or join one by value.
 */
export function isBrandChromatic(color: Oklch): boolean {
  if (color.c < MIN_RAMP_CHROMA) return false;
  if (color.l < DARK_LIGHTNESS && color.c < DARK_MIN_CHROMA) return false;
  return saturation(color) >= MIN_SATURATION;
}

/**
 * The opaque colour a translucent one paints over `backdrop` (white when
 * unknown), mixed in OKLab. `--slate-a1: #00005503` is a near-white, not a blue.
 */
export function composite(color: Oklch, backdrop: Oklch | null = null): Oklch {
  if (color.alpha >= 1) return color;
  const under = backdrop ?? { l: 1, c: 0, h: 0, alpha: 1 };
  const alpha = Math.max(0, color.alpha);
  const rad = Math.PI / 180;
  const a = alpha * color.c * Math.cos(color.h * rad) + (1 - alpha) * under.c * Math.cos(under.h * rad);
  const b = alpha * color.c * Math.sin(color.h * rad) + (1 - alpha) * under.c * Math.sin(under.h * rad);
  const c = Math.hypot(a, b);
  const h = c < 1e-6 ? color.h : (Math.atan2(b, a) / rad + 360) % 360;
  return { l: alpha * color.l + (1 - alpha) * under.l, c, h, alpha: 1 };
}

/** True when `color` belongs to the hue ramp of `source`. Greys and tinted greys never do. */
export function inRamp(color: Oklch, source: Oklch): boolean {
  return (
    isBrandChromatic(color) && isBrandChromatic(source) && hueDistance(color.h, source.h) <= RAMP_HUE_TOLERANCE
  );
}

/** Canonical hex without its alpha byte. */
export function opaqueHex(hex: string): string {
  return hex.slice(0, 7);
}
