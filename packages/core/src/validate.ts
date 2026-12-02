import { COLOR_ROLES, LOGO_SLOT_KINDS, SCHEMA_VERSION, type ThemeSpec } from './types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Structural check for untrusted input (storage, network, user upload). */
export function isThemeSpec(value: unknown): value is ThemeSpec {
  if (!isRecord(value)) return false;
  if (value['version'] !== SCHEMA_VERSION || typeof value['name'] !== 'string') return false;
  const { colors, logos } = value;
  if (!isRecord(colors) || !isRecord(logos)) return false;
  const roles: readonly string[] = COLOR_ROLES;
  const kinds: readonly string[] = LOGO_SLOT_KINDS;
  const colorsOk = Object.entries(colors).every(
    ([role, color]) => roles.includes(role) && typeof color === 'string',
  );
  const logosOk = Object.entries(logos).every(
    ([kind, asset]) => kinds.includes(kind) && isRecord(asset) && typeof asset['src'] === 'string',
  );
  return colorsOk && logosOk;
}

export function emptyThemeSpec(name = 'Untitled'): ThemeSpec {
  return { version: SCHEMA_VERSION, name, colors: {}, logos: {} };
}
