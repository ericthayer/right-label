import {
  COLOR_ROLES,
  LOGO_SLOT_KINDS,
  LOGO_TECHNIQUES,
  SCHEMA_VERSION,
  type LogoSlot,
  type RoleBinding,
  type ThemeSpec,
  type TokenMap,
  type VariableBinding,
} from './types.js';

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

function isArrayOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isVariableBinding(value: unknown): value is VariableBinding {
  if (!isRecord(value)) return false;
  const channel = value['channel'];
  return (
    isString(value['name']) &&
    isString(value['scope']) &&
    isString(value['value']) &&
    (channel === undefined || channel === 'h' || channel === 's' || channel === 'l')
  );
}

function isTextPair(value: unknown): value is { text: string; background: string } {
  return isRecord(value) && isString(value['text']) && isString(value['background']);
}

function isRoleBinding(value: unknown): value is RoleBinding {
  if (!isRecord(value)) return false;
  const { foreground, foregroundVariables, textOn } = value;
  return (
    isString(value['source']) &&
    isArrayOf(value['variables'], isVariableBinding) &&
    isArrayOf(value['literals'], isString) &&
    (foreground === undefined || isString(foreground)) &&
    (foregroundVariables === undefined || isArrayOf(foregroundVariables, isVariableBinding)) &&
    (textOn === undefined || isArrayOf(textOn, isTextPair))
  );
}

function isSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isLogoSlot(value: unknown): value is LogoSlot {
  if (!isRecord(value)) return false;
  const kinds: readonly unknown[] = LOGO_SLOT_KINDS;
  const techniques: readonly unknown[] = LOGO_TECHNIQUES;
  return (
    kinds.includes(value['kind']) &&
    techniques.includes(value['technique']) &&
    isString(value['selector']) &&
    isSize(value['width']) &&
    isSize(value['height']) &&
    (value['matches'] === undefined || (Number.isInteger(value['matches']) && Number(value['matches']) >= 1)) &&
    (value['region'] === undefined || isString(value['region']))
  );
}

/**
 * Structural check for an untrusted token map (network, messaging, upload).
 * It proves the shape only: names, scopes, selectors and colours are still
 * vetted where they are used (`compileTheme`, the runtime).
 */
export function isTokenMap(value: unknown): value is TokenMap {
  if (!isRecord(value)) return false;
  if (value['version'] !== SCHEMA_VERSION || typeof value['pinned'] !== 'boolean') return false;
  const { roles, coverage } = value;
  if (!isRecord(roles) || !isArrayOf(value['logoSlots'], isLogoSlot)) return false;
  if (coverage !== undefined && !(isSize(coverage) && coverage <= 1)) return false;
  const known: readonly string[] = COLOR_ROLES;
  return Object.entries(roles).every(([role, binding]) => known.includes(role) && isRoleBinding(binding));
}

export function emptyThemeSpec(name = 'Untitled'): ThemeSpec {
  return { version: SCHEMA_VERSION, name, colors: {}, logos: {} };
}
