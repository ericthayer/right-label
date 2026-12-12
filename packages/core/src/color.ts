import { parseCssColor } from './color-parse.js';
import {
  clamp,
  gamutChroma,
  normalizeHue,
  oklabToOklch,
  oklchToAb,
  oklchToSrgb,
  relativeLuminance,
} from './color-space.js';

/** A colour in OKLCH. `l` 0..1, `c` >= 0, `h` degrees 0..360, `alpha` 0..1. */
export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
  readonly alpha: number;
}

/**
 * A `from` colour with chroma below this is treated as achromatic by
 * `remapColor`: its hue is noise, so hue rotation and chroma scaling are
 * replaced by an additive shift (see `remapColor`).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export const ACHROMATIC_CHROMA = 0.02;

/**
 * Parses any supported CSS colour string. Returns null when unparseable.
 *
 * Supported: hex (3, 4, 6, 8 digits), `rgb()`/`rgba()`, `hsl()`/`hsla()`
 * (legacy comma and modern space/slash syntax), `hwb()`, `oklch()`, `oklab()`,
 * `color(srgb ...)`, `color(srgb-linear ...)`, `transparent` and the CSS named
 * colours. Anything that needs a cascade to resolve (`var()`, `color-mix()`,
 * `currentColor`, `calc()`) is rejected. Case and whitespace tolerant.
 */
export function parseColor(input: string): Oklch | null {
  return parseCssColor(input);
}

function hexByte(unit: number): string {
  return Math.round(clamp(unit, 0, 1) * 255)
    .toString(16)
    .padStart(2, '0');
}

/**
 * Serialises to a canonical lowercase hex string (`#rrggbb` or `#rrggbbaa`).
 * Colours outside sRGB are gamut-mapped by reducing chroma at constant
 * lightness and hue. The alpha byte is written only when it rounds below `ff`.
 */
export function toHex(color: Oklch): string {
  const rgb = oklchToSrgb(color);
  const alpha = hexByte(Number.isFinite(color.alpha) ? color.alpha : 1);
  return `#${hexByte(rgb.r)}${hexByte(rgb.g)}${hexByte(rgb.b)}${alpha === 'ff' ? '' : alpha}`;
}

/**
 * Returns `color` with its chroma reduced just enough to be displayable in sRGB.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function clampToGamut(color: Oklch): Oklch {
  const c = gamutChroma(color);
  return c === color.c ? color : { ...color, c };
}

/**
 * Position of lightness `l` in a ramp anchored at `anchor`: 1 at the anchor,
 * falling linearly to 0 at black and at white.
 */
function rampWeight(l: number, anchor: number): number {
  if (l < anchor) return l / anchor;
  if (l > anchor) return (1 - l) / (1 - anchor);
  return 1;
}

/**
 * Carries one member of a ramp (hover, active, tints) across to a new brand
 * colour. Hue and chroma shift the way `from` shifts to `to`; lightness is
 * remapped so `from` lands exactly on `to` and the ramp keeps its order.
 * Invariants: `remapColor(from, from, to)` equals `to`, and
 * `remapColor(x, a, a)` equals `x`.
 *
 * Lightness: piecewise linear through 0→0, `from.l`→`to.l`, 1→1, so it is
 * monotonic. When `from.l` is exactly 0 or 1 one segment has zero width and
 * the other spans the whole ramp (black→orange maps greys onto `to.l`..1).
 *
 * Hue and chroma, chromatic `from` (`c >= ACHROMATIC_CHROMA`): hue rotates by
 * `to.h - from.h`, chroma scales by `to.c / from.c`.
 *
 * Hue and chroma, achromatic `from` (black, white, greys, e.g. the shadcn
 * default primary): `from` has no usable hue and scaling would divide by ~0.
 * Instead the OKLab a/b offset `to - from` is added, weighted by how close
 * the colour sits to `from` in the ramp (1 at `from.l`, fading linearly to 0
 * at black and white). `from` itself therefore adopts `to`'s hue and chroma
 * exactly, lighter and darker ramp members adopt `to`'s hue with
 * proportionally less chroma, and pure black and white stay neutral.
 *
 * Alpha is preserved from `color` (so the first invariant holds for equal
 * alphas). The result may lie outside sRGB; `toHex` gamut-maps it.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function remapColor(color: Oklch, from: Oklch, to: Oklch): Oklch {
  let l: number;
  if (color.l < from.l) l = (color.l * to.l) / from.l;
  else if (color.l > from.l) l = to.l + ((color.l - from.l) * (1 - to.l)) / (1 - from.l);
  else l = to.l;
  l = clamp(l, 0, 1);

  if (from.c >= ACHROMATIC_CHROMA) {
    return {
      l,
      c: (color.c * to.c) / from.c,
      h: normalizeHue(color.h + (to.h - from.h)),
      alpha: color.alpha,
    };
  }

  const weight = rampWeight(color.l, from.l);
  const base = oklchToAb(color);
  const source = oklchToAb(from);
  const target = oklchToAb(to);
  const a = base.a + weight * (target.a - source.a);
  const b = base.b + weight * (target.b - source.b);
  const shifted = oklabToOklch(l, a, b, color.alpha, 1e-9);
  return shifted.c === 0 ? { ...shifted, h: color.h } : shifted;
}

function luminance(color: Oklch): number {
  return relativeLuminance(oklchToSrgb(color));
}

function ratioOf(lumA: number, lumB: number): number {
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

/**
 * WCAG 2.x contrast ratio, 1 to 21. Alpha is ignored: both colours are
 * treated as opaque, so composite translucent colours before calling.
 * Colours outside sRGB are gamut-mapped first.
 */
export function contrastRatio(a: Oklch, b: Oklch): number {
  return ratioOf(luminance(a), luminance(b));
}

/** Margin added to the search target so 8-bit rounding cannot undo the result. */
const CONTRAST_MARGIN = 0.02;

/**
 * Finds the lightness closest to `start` (moving towards `end`) at which the
 * colour's luminance satisfies `passes`. `end` must already pass.
 */
function searchLightness(
  color: Oklch,
  start: number,
  end: number,
  passes: (lum: number) => boolean,
): number {
  let failing = start;
  let passing = end;
  for (let i = 0; i < 32; i += 1) {
    const mid = (failing + passing) / 2;
    if (passes(luminance({ ...color, l: mid }))) passing = mid;
    else failing = mid;
  }
  return passing;
}

/**
 * Adjusts the lightness of `foreground` until it meets `minRatio` on `background`.
 *
 * Hue and alpha are kept; chroma is kept as far as the sRGB gamut allows at
 * the new lightness (the returned colour is always in gamut when changed).
 * Both directions are considered: if lightening and darkening can each reach
 * the ratio, the smaller lightness change wins; if only one can, that one is
 * used. When neither black nor white reaches `minRatio`, whichever of the two
 * contrasts better is returned as a best effort. A foreground that already
 * passes is returned unchanged.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function ensureContrast(foreground: Oklch, background: Oklch, minRatio: number): Oklch {
  const bgLum = luminance(background);
  if (ratioOf(luminance(foreground), bgLum) >= minRatio) return foreground;

  const lighterLimit = ratioOf(1, bgLum);
  const darkerLimit = ratioOf(0, bgLum);
  const target = minRatio + CONTRAST_MARGIN;
  const candidates: Oklch[] = [];
  if (lighterLimit >= minRatio) {
    const needed = (bgLum + 0.05) * target - 0.05;
    const l = searchLightness(foreground, foreground.l, 1, (lum) => lum >= needed);
    candidates.push(clampToGamut({ ...foreground, l }));
  }
  if (darkerLimit >= minRatio) {
    const needed = (bgLum + 0.05) / target - 0.05;
    const l = searchLightness(foreground, foreground.l, 0, (lum) => lum <= needed);
    candidates.push(clampToGamut({ ...foreground, l }));
  }
  const [first, second] = candidates;
  if (first && second) {
    return Math.abs(first.l - foreground.l) <= Math.abs(second.l - foreground.l) ? first : second;
  }
  if (first) return first;
  return { ...foreground, l: lighterLimit >= darkerLimit ? 1 : 0, c: 0 };
}
