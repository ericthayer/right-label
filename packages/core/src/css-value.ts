/**
 * Format-preserving read/write of custom property values.
 *
 * Hosts consume colour variables in different ways: as a full colour
 * (`color: var(--x)`), or as bare channels wrapped at the use site
 * (`hsl(var(--x))`, `rgb(var(--x) / 0.5)`, `oklch(var(--x))`). A re-declared
 * value must keep the authored form or the host's own CSS stops parsing.
 *
 * Nothing from the authored string is ever echoed: `serializeValue` builds
 * its output from numbers only, which is what makes the emitted CSS
 * injection-proof.
 */
import { clampToGamut, parseColor, toHex, type Oklch } from './color.js';
import { angle, parseNumeric, type NumericToken } from './color-parse.js';
import { clamp, hslToSrgb, normalizeHue, oklchToSrgb, srgbToHsl, srgbToOklch } from './color-space.js';

/** @internal Shared between Right Label packages; not covered by semver (docs/api.md). */
export type ValueFormat =
  /** A complete CSS colour. Re-emitted as hex, which is valid wherever any colour is. */
  | { readonly kind: 'color' }
  /** `222.2 47.4% 11.2%`, as consumed by `hsl(var(--x))`. */
  | { readonly kind: 'hsl-channels'; readonly commas: boolean; readonly degrees: boolean }
  /** `59 130 246` or `59, 130, 246`, as consumed by `rgb(var(--x))`. */
  | { readonly kind: 'rgb-channels'; readonly commas: boolean }
  /** `0.62 0.19 259` or `62% 0.19 259`, as consumed by `oklch(var(--x))`. */
  | { readonly kind: 'oklch-channels'; readonly percentLightness: boolean };

/** @internal Shared between Right Label packages; not covered by semver (docs/api.md). */
export interface ParsedValue {
  readonly color: Oklch;
  readonly format: ValueFormat;
}

const MAX_VALUE_LENGTH = 200;

function splitChannels(
  text: string,
): { readonly tokens: readonly string[]; readonly commas: boolean; readonly alpha: string | undefined } | null {
  const [main = '', alpha, ...rest] = text.split('/');
  if (rest.length > 0) return null;
  const commas = main.includes(',');
  const tokens = commas ? main.split(',').map((t) => t.trim()) : main.trim().split(/\s+/);
  if (tokens.length !== 3 || (commas && alpha !== undefined)) return null;
  return { tokens, commas, alpha: alpha?.trim() };
}

function parseChannelAlpha(token: string | undefined): number | null {
  if (token === undefined) return 1;
  const numeric = parseNumeric(token);
  if (!numeric || (numeric.unit !== '' && numeric.unit !== '%')) return null;
  return clamp(numeric.unit === '%' ? numeric.value / 100 : numeric.value, 0, 1);
}

/**
 * Interprets bare channels. The forms overlap, so the rules are, in order:
 * 1. number-or-angle, percent, percent → HSL.
 * 2. percent, number, number (space separated) → OKLCH with percent lightness.
 * 3. three unitless numbers, space separated, lightness <= 1, chroma <= 0.5
 *    and at least one of those two written with a decimal point (`1.0 0 0`) → OKLCH.
 * 4. three unitless numbers within 0..255 → RGB.
 * All-integer triples such as `0 0 0` or `1 0 0` are therefore read as RGB.
 */
function parseChannels(text: string): ParsedValue | null {
  const split = splitChannels(text);
  if (!split) return null;
  const alpha = parseChannelAlpha(split.alpha);
  const [t0, t1, t2] = split.tokens.map((token) => parseNumeric(token));
  if (!t0 || !t1 || !t2 || alpha === null) return null;
  const { commas } = split;

  if (t1.unit === '%' && t2.unit === '%') {
    const hue = t0.unit === '%' ? null : angle(t0);
    if (hue === null) return null;
    const rgb = hslToSrgb(hue, clamp(t1.value / 100, 0, 1), clamp(t2.value / 100, 0, 1));
    const format: ValueFormat = { kind: 'hsl-channels', commas, degrees: t0.unit === 'deg' };
    return { color: srgbToOklch(rgb, alpha), format };
  }
  if (t1.unit !== '') return null;

  if (!commas && t0.unit === '%') {
    const hue = angle(t2);
    if (hue === null || t0.value < 0 || t1.value < 0) return null;
    const color = { l: clamp(t0.value / 100, 0, 1), c: t1.value, h: normalizeHue(hue), alpha };
    return { color, format: { kind: 'oklch-channels', percentLightness: true } };
  }
  if (t0.unit !== '') return null;

  const fractional = /[.e]/.test(`${split.tokens[0] ?? ''}${split.tokens[1] ?? ''}`);
  if (!commas && fractional && t0.value >= 0 && t0.value <= 1 && t1.value >= 0 && t1.value <= 0.5) {
    const hue = angle(t2);
    if (hue === null) return null;
    const color = { l: t0.value, c: t1.value, h: normalizeHue(hue), alpha };
    return { color, format: { kind: 'oklch-channels', percentLightness: false } };
  }
  if (t2.unit !== '') return null;

  const inRange = (token: NumericToken): boolean => token.value >= 0 && token.value <= 255;
  if (!inRange(t0) || !inRange(t1) || !inRange(t2)) return null;
  const rgb = { r: t0.value / 255, g: t1.value / 255, b: t2.value / 255 };
  return { color: srgbToOklch(rgb, alpha), format: { kind: 'rgb-channels', commas } };
}

/**
 * Reads a custom property value as a colour, remembering its authored form.
 * Returns null for anything that is not a single static colour (`var()`,
 * `calc()`, gradients, multiple values).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function parseVariableValue(value: string): ParsedValue | null {
  if (typeof value !== 'string' || value.length > MAX_VALUE_LENGTH) return null;
  const text = value.trim().toLowerCase();
  const color = parseColor(text);
  if (color) return { color, format: { kind: 'color' } };
  return parseChannels(text);
}

/** Fixed-precision number without trailing zeros or a negative zero. */
function num(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function hueText(degrees: number, digits: number): string {
  const text = num(normalizeHue(degrees), digits);
  return text === '360' ? '0' : text;
}

function alphaSuffix(alpha: number): string {
  return alpha < 1 ? ` / ${num(clamp(alpha, 0, 1), 3)}` : '';
}

/**
 * Writes `color` in the given authored form. The output consists only of
 * digits, `.`, `%`, `#`, hex letters, `deg`, spaces, commas and `/`.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function serializeValue(input: Oklch, format: ValueFormat): string {
  const finite = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback);
  const alpha = finite(input.alpha, 1);
  const color = { l: finite(input.l, 0), c: finite(input.c, 0), h: finite(input.h, 0), alpha };
  switch (format.kind) {
    case 'color':
      return toHex(color);
    case 'hsl-channels': {
      const hsl = srgbToHsl(oklchToSrgb(color));
      const hue = `${hueText(hsl.h, 1)}${format.degrees ? 'deg' : ''}`;
      const parts = [hue, `${num(hsl.s * 100, 1)}%`, `${num(hsl.l * 100, 1)}%`];
      return format.commas ? parts.join(', ') : parts.join(' ') + alphaSuffix(alpha);
    }
    case 'rgb-channels': {
      const rgb = oklchToSrgb(color);
      const parts = [rgb.r, rgb.g, rgb.b].map((v) => String(Math.round(v * 255)));
      return format.commas ? parts.join(', ') : parts.join(' ') + alphaSuffix(alpha);
    }
    case 'oklch-channels': {
      const mapped = clampToGamut({ ...color, l: clamp(color.l, 0, 1) });
      const lightness = format.percentLightness ? `${num(mapped.l * 100, 2)}%` : num(mapped.l, 4);
      return `${lightness} ${num(mapped.c, 4)} ${hueText(mapped.h, 2)}` + alphaSuffix(alpha);
    }
  }
}

/**
 * One channel of an HSL colour split over sibling variables (`VariableBinding.channel`).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export type HslChannel = 'h' | 's' | 'l';

/**
 * The split HSL channels, in `hsl()` order.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export const HSL_CHANNELS: readonly HslChannel[] = ['h', 's', 'l'];

const CHANNEL_SUFFIX: Readonly<Record<HslChannel, RegExp>> = {
  h: /-(?:h|hue)$/i,
  s: /-(?:s|sat|saturation)$/i,
  l: /-(?:l|lightness)$/i,
};

/**
 * The channel a variable name ends in (`--bulma-primary-h` → `h`), or null.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function channelOfName(name: string): HslChannel | null {
  return HSL_CHANNELS.find((channel) => CHANNEL_SUFFIX[channel].test(name)) ?? null;
}

/**
 * The name split channel siblings share (`--bulma-primary` for `--bulma-primary-h`).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function channelStem(name: string, channel: HslChannel): string | null {
  const stem = name.replace(CHANNEL_SUFFIX[channel], '');
  return stem === name || stem.length < 3 ? null : stem;
}

/**
 * Reads one split HSL channel: the hue as a number or angle (degrees), the
 * saturation and lightness as percentages (0..1). `degrees` is true when the
 * hue was written with `deg`. Null for anything else (`var()`, `calc()`).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function parseChannelValue(value: string, channel: HslChannel): { readonly value: number; readonly degrees: boolean } | null {
  if (typeof value !== 'string' || value.length > 32) return null;
  const token = parseNumeric(value.trim().toLowerCase());
  if (!token) return null;
  if (channel === 'h') {
    const hue = token.unit === '%' ? null : angle(token);
    return hue === null ? null : { value: normalizeHue(hue), degrees: token.unit === 'deg' };
  }
  return token.unit === '%' ? { value: clamp(token.value / 100, 0, 1), degrees: false } : null;
}

/**
 * Split channel siblings declared together in one scope, and the colour they compose.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export interface ChannelGroup<T> {
  readonly stem: string;
  readonly scope: string;
  readonly parts: Readonly<Record<HslChannel, T>>;
  readonly color: Oklch;
  /** The hue was written with `deg`. */
  readonly degrees: boolean;
}

/**
 * Finds HSL colours split over sibling variables (Bulma's `--bulma-primary-h`,
 * `-s`, `-l`, consumed as `hsl(var(--x-h), var(--x-s), var(--x-l))`): three
 * declarations in one scope whose names share a stem and whose values are
 * static channels. The first declaration of each channel per scope counts.
 * Groups come in the order their first member was seen.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function groupSplitChannels<T extends { readonly name: string; readonly scope: string; readonly value: string }>(
  variables: readonly T[],
  channelOf: (variable: T) => HslChannel | null,
): ChannelGroup<T>[] {
  const partial = new Map<string, { stem: string; scope: string; parts: Partial<Record<HslChannel, T>> }>();
  for (const variable of variables) {
    const channel = channelOf(variable);
    const stem = channel === null ? null : channelStem(variable.name, channel);
    if (channel === null || stem === null || parseChannelValue(variable.value, channel) === null) continue;
    const scope = variable.scope.trim();
    const key = `${scope}\n${stem}`;
    let entry = partial.get(key);
    if (!entry) partial.set(key, (entry = { stem, scope, parts: {} }));
    entry.parts[channel] ??= variable;
  }
  const groups: ChannelGroup<T>[] = [];
  for (const { stem, scope, parts } of partial.values()) {
    const { h, s, l } = parts;
    const hue = h && parseChannelValue(h.value, 'h');
    const saturation = s && parseChannelValue(s.value, 's');
    const lightness = l && parseChannelValue(l.value, 'l');
    if (!h || !s || !l || !hue || !saturation || !lightness) continue;
    const color = srgbToOklch(hslToSrgb(hue.value, saturation.value, lightness.value), 1);
    groups.push({ stem, scope, parts: { h, s, l }, color, degrees: hue.degrees });
  }
  return groups;
}

/**
 * Writes one channel of `color` as a split HSL channel: `21.6deg` or `21.6`, `90.1%`.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function serializeChannel(input: Oklch, channel: HslChannel, degrees: boolean): string {
  const finite = (value: number): number => (Number.isFinite(value) ? value : 0);
  const color = clampToGamut({ l: clamp(finite(input.l), 0, 1), c: finite(input.c), h: finite(input.h), alpha: 1 });
  const hsl = srgbToHsl(oklchToSrgb(color));
  if (channel === 'h') return `${hueText(hsl.h, 1)}${degrees ? 'deg' : ''}`;
  return `${num((channel === 's' ? hsl.s : hsl.l) * 100, 1)}%`;
}
