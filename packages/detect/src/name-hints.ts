/** What a custom property's name says about its role. Pure. */
import type { ColorRole } from '@right-label/core';

/** `base`: the role colour itself. `variant`: hover/tint/shade. `foreground`: text placed on the role. */
export type HintKind = 'base' | 'variant' | 'foreground';

export interface NameHint {
  readonly role: ColorRole;
  readonly kind: HintKind;
  /** 0..1 confidence in the name alone. */
  readonly strength: number;
}

/** Library and namespace tokens that carry no meaning: `--bs-`, `--mui-palette-`, `--p-`, `--v-theme-`, `--ant-color-`. */
const PREFIXES = new Set([
  'bs', 'mui', 'palette', 'p', 'v', 'theme', 'ant', 'color', 'colour', 'colors', 'tw', 'chakra',
  'md', 'sys', 'ref', 'mdc', 'mat', 'el', 'ion', 'sl', 'wa', 'clr', 'ui', 'rl', 'global',
  'semantic', 'token', 'tokens', 'c', 'kendo', 'dx', 'n', 'pf', 'nextui', 'heroui', 'app',
  'main', 'page', 'site', 'base', 'default', 'vp', 'ifm', 'sys',
]);
const FORMATS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'oklch', 'channel', 'channels', 'raw', 'value', 'hex', 'triplet']);
/**
 * Status and utility words. `disabled` is not one: it names a state of a
 * component, and `.btn-primary { --bs-btn-disabled-bg: #0d6efd }` is the
 * brand (a grey disabled colour never joins a chromatic role by value).
 */
const SEMANTIC = new Set([
  'danger', 'error', 'destructive', 'success', 'warning', 'warn', 'info', 'muted',
  'chart', 'invalid', 'valid', 'negative', 'positive', 'critical', 'caution', 'notice', 'alert',
]);
const BRAND: Readonly<Record<string, ColorRole>> = {
  primary: 'primary',
  brand: 'primary',
  secondary: 'secondary',
  accent: 'accent',
  tertiary: 'accent',
};
const SURFACE_WORDS = new Set(['background', 'bg', 'surface', 'canvas']);
const TEXT_WORDS = new Set(['foreground', 'fg', 'text']);
/** After a role word: the colour placed on the role (`--primary-foreground`, daisyUI `--color-primary-content`). */
const FOREGROUND_WORDS = new Set(['foreground', 'fg', 'contrast', 'on', 'inverse', 'inverted', 'content']);
/** Grey scales of Tailwind, Radix, MUI, Bootstrap and daisyUI: never a brand colour, whatever their value. */
const GREY_SCALES = new Set(['gray', 'grey', 'slate', 'zinc', 'neutral', 'stone', 'mauve', 'sand', 'sage']);
/**
 * Neutral UI slots. Placed before an ordinal role word they name a hierarchy
 * level of that slot, not a brand colour: `text-primary` is the main text
 * colour, `border-secondary` the lighter border, `layer-accent` a grey layer.
 */
const NEUTRAL_SLOTS = new Set([
  'text', 'foreground', 'fg', 'background', 'bg', 'surface', 'card', 'popover', 'border', 'divider',
  'outline', 'separator', 'fill', 'layer', 'field', 'icon', 'shadow', 'overlay', 'backdrop', 'scrim',
  'canvas', 'paper', 'placeholder', 'heading',
]);
/** Role words that also rank neutral levels. `brand` never does: `--cds-background-brand` is the brand. */
const ORDINALS = new Set(['primary', 'secondary', 'tertiary', 'accent']);
const BRAND_ROLES: ReadonlySet<ColorRole> = new Set<ColorRole>(['primary', 'secondary', 'accent']);
/** Tokens that may accompany a surface or text word without changing its meaning. */
const NEUTRAL = new Set(['default', 'base', 'body', 'page', 'app', 'main', 'color', 'primary', 'normal', 'container', 'paper', '0']);
const BASE_SUFFIXES = new Set(['color', 'main', 'base', 'default']);

/** Splits `--mui-palette-primary-mainChannel` into `[mui, palette, primary, main, channel]`. */
export function tokenizeName(name: string): string[] {
  return name
    .replace(/^--/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token !== '');
}

function meaningfulTokens(name: string): { tokens: string[]; library: string } {
  const tokens = tokenizeName(name);
  const library = tokens[0] ?? '';
  while (tokens.length > 1 && PREFIXES.has(tokens[0] ?? '')) tokens.shift();
  while (tokens.length > 1 && FORMATS.has(tokens[tokens.length - 1] ?? '')) tokens.pop();
  return { tokens, library };
}

/**
 * True when the name marks a neutral, whatever namespace precedes it: a grey
 * scale (`--color-slate-400`, `--bs-gray`, daisyUI `--color-base-200`) or a
 * neutral slot ranked by an ordinal (`--muidocs-palette-text-primary`,
 * `--ant-color-border-secondary`, `--cds-text-primary`). Such variables never
 * join primary, secondary or accent.
 */
export function isNeutralName(name: string): boolean {
  const tokens = tokenizeName(name);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    if (GREY_SCALES.has(token)) return true;
    if (token === 'base' && /^(\d+|content)$/.test(tokens[i + 1] ?? '')) return true;
  }
  const ordinal = tokens.findIndex((token) => ORDINALS.has(token));
  return ordinal > 0 && tokens.slice(0, ordinal).some((token) => NEUTRAL_SLOTS.has(token));
}

/** True when the name reads as a status or utility colour that must stay out of brand ramps. */
export function isSemanticName(name: string): boolean {
  return tokenizeName(name).some((token) => SEMANTIC.has(token));
}

const SEMANTIC_SELECTOR = /error|danger|invalid|success|warning|destructive|alert|toast|notif|valid|(?:^|[^a-z])info(?:$|[^a-z])/i;

/** True when a selector targets status UI (`.btn-danger`, `.alert-success`, `.is-invalid`). */
export function isSemanticSelector(selector: string): boolean {
  return SEMANTIC_SELECTOR.test(selector);
}

/** Which side of a text/background pair a name refers to, when it says. */
export function nameLayer(name: string): 'background' | 'foreground' | null {
  const { tokens } = meaningfulTokens(name);
  if (tokens.some((token) => SURFACE_WORDS.has(token) || token === 'fill')) return 'background';
  if (tokens.some((token) => TEXT_WORDS.has(token) || token === 'contrast')) return 'foreground';
  return tokens[tokens.length - 1] === 'color' ? 'foreground' : null;
}

function layerHint(role: ColorRole, rest: readonly string[]): NameHint | null {
  if (rest.length === 0) return { role, kind: 'base', strength: 1 };
  return rest.every((token) => NEUTRAL.has(token)) ? { role, kind: 'base', strength: 0.8 } : null;
}

function brandHint(tokens: readonly string[], library: string): NameHint | null {
  let index = tokens.findIndex((token) => token in BRAND);
  if (index === -1) return null;
  // `--brand-secondary` names the secondary colour of the brand.
  if (tokens[index] === 'brand' && (tokens[index + 1] ?? '') in BRAND) index++;
  const role = BRAND[tokens[index] ?? ''];
  if (role === undefined) return null;
  const before = tokens.slice(0, index).filter((token) => token !== 'brand');
  const after = tokens.slice(index + 1);
  // Bootstrap 5.3 `--bs-secondary-color` / `--bs-tertiary-bg` are body text and surface tints.
  if (library === 'bs' && role !== 'primary' && after.length === 1 && /^(color|bg)$/.test(after[0] ?? '')) {
    return null;
  }
  while (after.length > 0 && BASE_SUFFIXES.has(after[after.length - 1] ?? '')) after.pop();
  if (after.some((token) => FOREGROUND_WORDS.has(token))) return { role, kind: 'foreground', strength: 0.9 };
  if (after.length === 1 && after[0] === 'text') return { role, kind: 'foreground', strength: 0.6 };
  if (before.length > 0) return { role, kind: 'variant', strength: 0.5 };
  const tertiary = tokens[index] === 'tertiary' ? 0.6 : 1;
  if (after.length === 0) return { role, kind: 'base', strength: tertiary };
  if (after.length === 1 && /^\d{2,3}$/.test(after[0] ?? '')) {
    if (after[0] === '500') return { role, kind: 'base', strength: 0.9 * tertiary };
    if (after[0] === '600') return { role, kind: 'base', strength: 0.7 * tertiary };
  }
  return { role, kind: 'variant', strength: 0.5 };
}

/**
 * Reads a role out of a custom property name. Covers plain names
 * (`--primary`, `--brand-color`, `--background`, `--text`) and the conventions
 * of shadcn, Bootstrap, MUI, PrimeNG/PrimeVue, Vuetify, Ant Design and Material.
 */
export function classifyName(name: string): NameHint | null {
  const { tokens, library } = meaningfulTokens(name);
  if (tokens.length === 0 || tokens.length > 6 || tokens.some((token) => SEMANTIC.has(token))) return null;
  const hint = classifyTokens(stripNamespace(tokens), library);
  // A neutral name may still name the surface or text role, never a brand role.
  return hint && BRAND_ROLES.has(hint.role) && isNeutralName(name) ? null : hint;
}

/**
 * Drops one unknown namespace token (`acme`, `cds`, `muidocs`) and the known
 * prefixes after it when what follows is a slot ranked by an ordinal
 * (`--acme-text-primary`), so the namespace cannot hide the slot word.
 */
function stripNamespace(tokens: readonly string[]): string[] {
  let next = 1;
  while (next < tokens.length - 1 && PREFIXES.has(tokens[next] ?? '')) next++;
  const slot = tokens[next] ?? '';
  const known = (token: string): boolean => token in BRAND || SURFACE_WORDS.has(token) || TEXT_WORDS.has(token) || token === 'on';
  if (next < tokens.length - 1 && !known(tokens[0] ?? '') && (SURFACE_WORDS.has(slot) || TEXT_WORDS.has(slot))) {
    const rest = tokens.slice(next + 1);
    if (rest.some((token) => ORDINALS.has(token))) return tokens.slice(next);
  }
  return [...tokens];
}

function classifyTokens(tokens: readonly string[], library: string): NameHint | null {

  // `--on-primary`, `--v-theme-on-surface`, `--text-on-primary`.
  const on = tokens.indexOf('on');
  if (on !== -1 && on === tokens.length - 2) {
    const target = tokens[on + 1] ?? '';
    if (target in BRAND) return { role: BRAND[target] ?? 'primary', kind: 'foreground', strength: 0.9 };
    if (SURFACE_WORDS.has(target)) return { role: 'text', kind: 'base', strength: 0.8 };
    return null;
  }

  const first = tokens[0] ?? '';
  const rest = tokens.slice(1);
  // `--cds-background-brand`: a slot word followed by something else falls through to the brand reading.
  if (SURFACE_WORDS.has(first)) return layerHint('surface', rest) ?? brandHint(tokens, library);
  if (TEXT_WORDS.has(first)) return layerHint('text', rest) ?? brandHint(tokens, library);
  if (first === 'body' && rest.length === 1) {
    if (SURFACE_WORDS.has(rest[0] ?? '')) return { role: 'surface', kind: 'base', strength: 0.9 };
    if (TEXT_WORDS.has(rest[0] ?? '') || rest[0] === 'color') return { role: 'text', kind: 'base', strength: 0.9 };
  }
  return brandHint(tokens, library);
}
