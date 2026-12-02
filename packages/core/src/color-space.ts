/**
 * Colour space conversions and sRGB gamut mapping. Internal to core; the
 * public surface is `color.ts`.
 */
import type { Oklch } from './color.js';

/** An RGB triple, channels nominally 0..1. Gamma-encoded unless stated otherwise. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** Below this chroma an sRGB-derived colour is treated as exactly achromatic. */
const ACHROMATIC_EPSILON = 5e-5;
const GAMUT_EPSILON = 1e-5;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Normalises an angle in degrees to [0, 360). */
export function normalizeHue(degrees: number): number {
  const h = degrees % 360;
  return h < 0 ? h + 360 : h;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function toLinear(channel: number): number {
  const abs = Math.abs(channel);
  const linear = abs <= 0.04045 ? abs / 12.92 : ((abs + 0.055) / 1.055) ** 2.4;
  return channel < 0 ? -linear : linear;
}

function toGamma(channel: number): number {
  const abs = Math.abs(channel);
  const gamma = abs <= 0.0031308 ? abs * 12.92 : 1.055 * abs ** (1 / 2.4) - 0.055;
  return channel < 0 ? -gamma : gamma;
}

export function linearRgbToOklch(rgb: Rgb, alpha: number): Oklch {
  const l = Math.cbrt(0.4122214708 * rgb.r + 0.5363325363 * rgb.g + 0.0514459929 * rgb.b);
  const m = Math.cbrt(0.2119034982 * rgb.r + 0.6806995451 * rgb.g + 0.1073969566 * rgb.b);
  const s = Math.cbrt(0.0883024619 * rgb.r + 0.2817188376 * rgb.g + 0.6299787005 * rgb.b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return oklabToOklch(lightness, a, b, alpha, ACHROMATIC_EPSILON);
}

/** Gamma-encoded sRGB (0..1 channels) to OKLCH. Greys come out with `c` 0 and `h` 0. */
export function srgbToOklch(rgb: Rgb, alpha: number): Oklch {
  return linearRgbToOklch({ r: toLinear(rgb.r), g: toLinear(rgb.g), b: toLinear(rgb.b) }, alpha);
}

/** OKLab to OKLCH. Chroma below `snap` collapses to an exact grey with hue 0. */
export function oklabToOklch(l: number, a: number, b: number, alpha: number, snap = 0): Oklch {
  const c = Math.hypot(a, b);
  if (c <= snap) return { l: clamp(l, 0, 1), c: 0, h: 0, alpha };
  return { l: clamp(l, 0, 1), c, h: normalizeHue((Math.atan2(b, a) * 180) / Math.PI), alpha };
}

/** OKLCH to the OKLab `a`/`b` plane. */
export function oklchToAb(color: Oklch): { readonly a: number; readonly b: number } {
  const radians = (color.h * Math.PI) / 180;
  return { a: color.c * Math.cos(radians), b: color.c * Math.sin(radians) };
}

function oklchToLinearRgb(l: number, c: number, h: number): Rgb {
  const radians = (h * Math.PI) / 180;
  const a = c * Math.cos(radians);
  const b = c * Math.sin(radians);
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
}

function inGamut(rgb: Rgb): boolean {
  const ok = (v: number): boolean => v >= -GAMUT_EPSILON && v <= 1 + GAMUT_EPSILON;
  return ok(rgb.r) && ok(rgb.g) && ok(rgb.b);
}

/**
 * Largest chroma not above `color.c` that is displayable in sRGB at the
 * colour's lightness and hue. Non-finite inputs are treated as 0.
 */
export function gamutChroma(color: Oklch): number {
  const l = clamp(finiteOr(color.l, 0), 0, 1);
  const h = finiteOr(color.h, 0);
  const c = Math.max(0, finiteOr(color.c, 0));
  if (c === 0 || inGamut(oklchToLinearRgb(l, c, h))) return c;
  let lo = 0;
  let hi = c;
  for (let i = 0; i < 30; i += 1) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinearRgb(l, mid, h))) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * OKLCH to gamma-encoded sRGB with every channel in 0..1. Out-of-gamut
 * colours are mapped by reducing chroma at constant lightness and hue.
 */
export function oklchToSrgb(color: Oklch): Rgb {
  const l = clamp(finiteOr(color.l, 0), 0, 1);
  const linear = oklchToLinearRgb(l, gamutChroma(color), finiteOr(color.h, 0));
  return {
    r: clamp(toGamma(linear.r), 0, 1),
    g: clamp(toGamma(linear.g), 0, 1),
    b: clamp(toGamma(linear.b), 0, 1),
  };
}

/** HSL (`h` degrees, `s` and `l` 0..1) to gamma-encoded sRGB. */
export function hslToSrgb(h: number, s: number, l: number): Rgb {
  const hue = normalizeHue(h);
  const amplitude = s * Math.min(l, 1 - l);
  const channel = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return l - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return { r: channel(0), g: channel(8), b: channel(4) };
}

/** HWB (`h` degrees, whiteness and blackness 0..1) to gamma-encoded sRGB. */
export function hwbToSrgb(h: number, whiteness: number, blackness: number): Rgb {
  if (whiteness + blackness >= 1) {
    const grey = whiteness / (whiteness + blackness);
    return { r: grey, g: grey, b: grey };
  }
  const pure = hslToSrgb(h, 1, 0.5);
  const scale = (v: number): number => v * (1 - whiteness - blackness) + whiteness;
  return { r: scale(pure.r), g: scale(pure.g), b: scale(pure.b) };
}

/** Gamma-encoded sRGB to HSL: `h` degrees 0..360, `s` and `l` 0..1. */
export function srgbToHsl(rgb: Rgb): { readonly h: number; readonly s: number; readonly l: number } {
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rgb.r) h = ((rgb.g - rgb.b) / d) % 6;
  else if (max === rgb.g) h = (rgb.b - rgb.r) / d + 2;
  else h = (rgb.r - rgb.g) / d + 4;
  return { h: normalizeHue(h * 60), s: clamp(s, 0, 1), l };
}

/** Linear-light sRGB to OKLCH, for `color(srgb-linear ...)`. */
export function linearSrgbToOklch(rgb: Rgb, alpha: number): Oklch {
  return linearRgbToOklch(rgb, alpha);
}

/** WCAG 2.x relative luminance of a gamma-encoded sRGB colour. */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}
