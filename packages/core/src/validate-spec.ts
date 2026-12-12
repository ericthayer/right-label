/**
 * The full gate for a ThemeSpec about to be stored or published: structure,
 * colours that core can read, the logo policy with content checks
 * (`logoSrcProblems`) and a length limit on every string, so a valid spec is
 * bounded in size. Pure and DOM-free, for a product's API layer.
 *
 * Separate from `validate.ts` so the runtime, which only needs the structural
 * check (`isThemeSpec`), does not bundle the SVG checker.
 */
import { parseColor } from './color.js';
import { logoSrcProblems } from './logo-content.js';
import { COLOR_ROLES, LOGO_SLOT_KINDS, SCHEMA_VERSION, type ThemeSpec } from './types.js';

/** Longest `ThemeSpec.name`, in characters. */
export const MAX_THEME_NAME_LENGTH = 200;
/** Longest colour string, in characters. */
export const MAX_COLOR_LENGTH = 100;
/** Longest `LogoAsset.alt`, in characters. */
export const MAX_LOGO_ALT_LENGTH = 300;

/** One problem with a spec. */
export interface ThemeSpecError {
  /**
   * Where the problem is, as dotted keys from the spec's root:
   * `version`, `name`, `colors.primary`, `logos.header.src`. Empty for the
   * value as a whole (not an object).
   */
  readonly path: string;
  /** A sentence that can be shown to the person who submitted the spec. */
  readonly message: string;
}

export type ThemeSpecValidation =
  | { readonly ok: true; readonly spec: ThemeSpec; readonly errors: readonly [] }
  | { readonly ok: false; readonly errors: readonly ThemeSpecError[] };

const TOP_LEVEL = ['version', 'name', 'colors', 'logos'] as const;
const ASSET_KEYS = ['src', 'alt'] as const;
const CONTROL = /[\u0000-\u001f\u007f]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const list = (items: readonly string[]): string => items.join(', ');
const quoted = (key: string): string => JSON.stringify(key.length > 40 ? `${key.slice(0, 40)}…` : key);

function checkText(errors: ThemeSpecError[], path: string, value: unknown, max: number, what: string): void {
  if (typeof value !== 'string') errors.push({ path, message: `The ${what} must be a string.` });
  else if (value.length > max) errors.push({ path, message: `The ${what} is longer than ${String(max)} characters.` });
  else if (CONTROL.test(value)) errors.push({ path, message: `The ${what} contains control characters.` });
}

function checkUnknownKeys(errors: ThemeSpecError[], value: Record<string, unknown>, known: readonly string[], at: string, what: string): void {
  for (const key of Object.keys(value)) {
    if (known.includes(key)) continue;
    errors.push({ path: `${at}${key}`, message: `Unknown ${what} ${quoted(key)}; expected one of: ${list(known)}.` });
  }
}

function checkColors(errors: ThemeSpecError[], colors: unknown): void {
  if (!isRecord(colors)) {
    errors.push({ path: 'colors', message: 'colors must be an object of colour strings by role.' });
    return;
  }
  const roles: readonly string[] = COLOR_ROLES;
  for (const [role, color] of Object.entries(colors)) {
    const path = `colors.${role}`;
    if (!roles.includes(role)) {
      errors.push({ path, message: `Unknown colour role ${quoted(role)}; expected one of: ${list(roles)}.` });
    } else if (typeof color !== 'string') {
      errors.push({ path, message: 'The colour must be a string.' });
    } else if (color.length > MAX_COLOR_LENGTH) {
      errors.push({ path, message: `The colour is longer than ${String(MAX_COLOR_LENGTH)} characters.` });
    } else if (parseColor(color) === null) {
      errors.push({
        path,
        message: `${quoted(color)} is not a colour Right Label can read. Use hex, rgb(), hsl(), hwb(), oklch(), oklab() or a CSS colour name; var(), color-mix() and currentColor are not accepted.`,
      });
    }
  }
}

function checkLogos(errors: ThemeSpecError[], logos: unknown): void {
  if (!isRecord(logos)) {
    errors.push({ path: 'logos', message: 'logos must be an object of logo assets by slot.' });
    return;
  }
  const kinds: readonly string[] = LOGO_SLOT_KINDS;
  for (const [kind, asset] of Object.entries(logos)) {
    const path = `logos.${kind}`;
    if (!kinds.includes(kind)) {
      errors.push({ path, message: `Unknown logo slot ${quoted(kind)}; expected one of: ${list(kinds)}.` });
      continue;
    }
    if (!isRecord(asset)) {
      errors.push({ path, message: 'A logo must be an object with a src.' });
      continue;
    }
    checkUnknownKeys(errors, asset, ASSET_KEYS, `${path}.`, 'logo field');
    if (asset['src'] === undefined) errors.push({ path: `${path}.src`, message: 'The logo has no src.' });
    else for (const problem of logoSrcProblems(asset['src'])) errors.push({ path: `${path}.src`, message: problem });
    if (asset['alt'] !== undefined) checkText(errors, `${path}.alt`, asset['alt'], MAX_LOGO_ALT_LENGTH, 'logo alt text');
  }
}

/**
 * Validates untrusted input (a request body, a stored row) as a ThemeSpec
 * before it is stored or served. Reports every problem with its path, e.g.
 * `{ path: 'logos.header.src', message: 'Logo URLs must use https: (got http:).' }`,
 * and repairs nothing (see `sanitizeLogoSrc` to repair an SVG logo).
 *
 * On success `spec` is the input itself, typed. A spec that passes also
 * passes `isThemeSpec`, every colour parses, every logo passes the logo
 * policy with its content, and there are no keys beyond the v1 schema.
 * Pure: no DOM, no I/O, safe to run in Node, Deno, Bun and edge runtimes.
 */
export function validateThemeSpec(value: unknown): ThemeSpecValidation {
  if (!isRecord(value)) {
    return { ok: false, errors: [{ path: '', message: 'A theme must be a JSON object with version, name, colors and logos.' }] };
  }
  const errors: ThemeSpecError[] = [];
  if (value['version'] !== SCHEMA_VERSION) {
    errors.push({ path: 'version', message: `Unsupported theme version; expected ${String(SCHEMA_VERSION)}.` });
  }
  checkText(errors, 'name', value['name'], MAX_THEME_NAME_LENGTH, 'theme name');
  checkColors(errors, value['colors']);
  checkLogos(errors, value['logos']);
  checkUnknownKeys(errors, value, TOP_LEVEL, '', 'field');
  return errors.length === 0 ? { ok: true, spec: value as unknown as ThemeSpec, errors: [] } : { ok: false, errors };
}
