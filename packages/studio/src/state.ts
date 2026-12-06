/** Pure helpers: spec edits and what the studio shows for a token map. */
import {
  parseColor,
  toHex,
  type ColorRole,
  type LogoAsset,
  type RoleBinding,
  type ThemeSpec,
  type TokenMap,
} from '@right-label/core';

export const ROLE_LABELS: Readonly<Record<ColorRole, string>> = {
  primary: 'Primary',
  secondary: 'Secondary',
  accent: 'Accent',
  surface: 'Surface',
  text: 'Text',
};

/** Canonical lowercase hex for any CSS colour core accepts, else null. */
export function normalizeColor(input: string): string | null {
  const parsed = parseColor(input.trim());
  return parsed === null ? null : toHex(parsed);
}

/** `#rrggbb` for `<input type="color">`, which has no alpha. */
export function opaqueHex(hex: string): string {
  return hex.slice(0, 7);
}

export function withColor(spec: ThemeSpec, role: ColorRole, hex: string): ThemeSpec {
  return { ...spec, colors: { ...spec.colors, [role]: hex } };
}

export function withoutColor(spec: ThemeSpec, role: ColorRole): ThemeSpec {
  const colors = { ...spec.colors };
  delete colors[role];
  return { ...spec, colors };
}

/** The design's rule: one file drives the header logo and the favicon. */
export function withLogo(spec: ThemeSpec, asset: LogoAsset): ThemeSpec {
  return { ...spec, logos: { ...spec.logos, header: asset, favicon: { src: asset.src } } };
}

export function bindingOf(tokenMap: TokenMap | null, role: ColorRole): RoleBinding | null {
  if (tokenMap === null || !Object.hasOwn(tokenMap.roles, role)) return null;
  return tokenMap.roles[role] ?? null;
}

/** The host's current colour for a role, canonical hex, or null when unknown. */
export function hostColor(tokenMap: TokenMap | null, role: ColorRole): string | null {
  const source = bindingOf(tokenMap, role)?.source;
  return typeof source === 'string' ? normalizeColor(source) : null;
}

export interface Detection {
  readonly text: string;
  /** True when `text` is a variable name, shown in the mono face. */
  readonly mono: boolean;
}

/** "--primary", "14 hard-coded colors" or "Not detected". */
export function detectionOf(tokenMap: TokenMap | null, role: ColorRole): Detection {
  const binding = bindingOf(tokenMap, role);
  if (binding === null) return { text: 'Not detected', mono: false };
  const variable = binding.variables[0];
  if (variable !== undefined) return { text: variable.name, mono: true };
  const literals = new Set(
    [binding.source, ...binding.literals].flatMap((value) => normalizeColor(value) ?? []),
  );
  const count = literals.size;
  if (count === 0) return { text: 'Not detected', mono: false };
  return { text: `${String(count)} hard-coded color${count === 1 ? '' : 's'}`, mono: false };
}

/** Coverage as a whole percentage, or null when unknown. */
export function coveragePercent(tokenMap: TokenMap | null): number | null {
  const coverage = tokenMap?.coverage;
  if (typeof coverage !== 'number' || !Number.isFinite(coverage)) return null;
  return Math.round(Math.min(1, Math.max(0, coverage)) * 100);
}

export interface SlotSize {
  readonly width: number;
  readonly height: number;
}

/** Rendered size of the host's first header logo slot, when known. */
export function headerSlotSize(tokenMap: TokenMap | null): SlotSize | null {
  const slot = tokenMap?.logoSlots.find((candidate) => candidate.kind === 'header');
  if (slot === undefined || !(slot.width > 0 && slot.height > 0)) return null;
  return { width: Math.round(slot.width), height: Math.round(slot.height) };
}

const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i;

/** True for http(s), blob and raster/SVG `data:` URLs: safe as an `<img src>`. */
export function isImageUrl(src: unknown): src is string {
  if (typeof src !== 'string' || src.trim() === '') return false;
  const text = src.trim();
  if (/^data:/i.test(text)) return DATA_IMAGE.test(text);
  try {
    const { protocol } = new URL(text);
    return protocol === 'https:' || protocol === 'http:' || protocol === 'blob:';
  } catch {
    return false;
  }
}

/** Deep-enough copy so later host mutation cannot reach the studio's baseline. */
export function cloneSpec(spec: ThemeSpec): ThemeSpec {
  return {
    ...spec,
    colors: { ...spec.colors },
    logos: Object.fromEntries(Object.entries(spec.logos).map(([kind, asset]) => [kind, { ...asset }])),
  };
}
