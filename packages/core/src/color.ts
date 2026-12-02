/** A colour in OKLCH. `l` 0..1, `c` >= 0, `h` degrees 0..360, `alpha` 0..1. */
export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
  readonly alpha: number;
}

/** Parses any supported CSS colour string. Returns null when unparseable. */
export function parseColor(_input: string): Oklch | null {
  throw new Error('not implemented: parseColor');
}

/** Serialises to a canonical lowercase hex string (`#rrggbb` or `#rrggbbaa`). */
export function toHex(_color: Oklch): string {
  throw new Error('not implemented: toHex');
}

/**
 * Moves `color` by the same hue and chroma shift that takes `from` to `to`,
 * keeping the colour's own lightness. This is what carries a whole ramp
 * (hover, active, tints) across to a new brand colour.
 */
export function remapColor(_color: Oklch, _from: Oklch, _to: Oklch): Oklch {
  throw new Error('not implemented: remapColor');
}

/** WCAG 2.x contrast ratio, 1 to 21. */
export function contrastRatio(_a: Oklch, _b: Oklch): number {
  throw new Error('not implemented: contrastRatio');
}

/** Adjusts the lightness of `foreground` until it meets `minRatio` on `background`. */
export function ensureContrast(_foreground: Oklch, _background: Oklch, _minRatio: number): Oklch {
  throw new Error('not implemented: ensureContrast');
}
