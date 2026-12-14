/** Input schemas and validation shared by the studio's and a host's WebMCP tools. */
import { COLOR_ROLES, MAX_THEME_NAME_LENGTH, type ColorRole, type ThemeSpec } from '@right-label/core';
import type { JsonSchema } from './model-context.js';
import { normalizeColor, withColor, withoutColor } from './state.js';

const ROLE_HELP: Readonly<Record<ColorRole, string>> = {
  primary: 'Main brand colour: primary buttons, links, focus.',
  secondary: 'Second brand colour: secondary buttons, navigation.',
  accent: 'Highlight colour: badges, charts, callouts.',
  surface: 'Page and card background.',
  text: 'Body text colour.',
};

/** `{ primary?, secondary?, accent?, surface?, text? }`: a colour string, or null to clear. */
export const COLORS_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: Object.fromEntries(
    COLOR_ROLES.map((role) => [
      role,
      {
        type: ['string', 'null'],
        description: `${ROLE_HELP[role]} Any CSS colour (hex, rgb(), hsl(), oklch(), a name). null removes the override.`,
      },
    ]),
  ),
};

export const NAME_SCHEMA: JsonSchema = {
  type: 'string',
  maxLength: MAX_THEME_NAME_LENGTH,
  description: 'Theme name, usually the customer or brand.',
};

/** Colour edits: canonical hex to set, or null to clear. */
export type ColorEdits = Partial<Record<ColorRole, string | null>>;

export interface ParsedEdits {
  readonly colors: ColorEdits;
  readonly name: string | null;
  /** One line per field that was rejected. Nothing is applied when any exist. */
  readonly errors: readonly string[];
}

function isRole(key: string): key is ColorRole {
  return (COLOR_ROLES as readonly string[]).includes(key);
}

/** Reads `{ colors?, name? }` from agent input. Unknown roles and unreadable colours are errors. */
export function parseEdits(input: Readonly<Record<string, unknown>>): ParsedEdits {
  const errors: string[] = [];
  const colors: ColorEdits = {};
  const raw = input['colors'];
  if (raw !== undefined && (typeof raw !== 'object' || raw === null || Array.isArray(raw))) {
    errors.push('colors must be an object keyed by role.');
  } else if (raw !== undefined) {
    for (const [key, value] of Object.entries(raw)) {
      if (!isRole(key)) {
        errors.push(`"${key}" is not a role. Roles: ${COLOR_ROLES.join(', ')}.`);
      } else if (value === null) {
        colors[key] = null;
      } else {
        const hex = typeof value === 'string' && value.length <= 100 ? normalizeColor(value) : null;
        if (hex === null) errors.push(`${key}: "${String(value)}" is not a CSS colour Right Label can read.`);
        else colors[key] = hex;
      }
    }
  }
  let name: string | null = null;
  const rawName = input['name'];
  if (typeof rawName === 'string' && rawName.trim() !== '') {
    if (rawName.length > MAX_THEME_NAME_LENGTH) errors.push(`name is longer than ${String(MAX_THEME_NAME_LENGTH)} characters.`);
    else name = rawName.trim();
  } else if (rawName !== undefined && typeof rawName !== 'string') {
    errors.push('name must be a string.');
  }
  return { colors, name, errors };
}

/** `spec` with the edits applied. */
export function withEdits(spec: ThemeSpec, edits: ParsedEdits): ThemeSpec {
  let next = edits.name === null ? spec : { ...spec, name: edits.name };
  for (const [role, hex] of Object.entries(edits.colors) as [ColorRole, string | null][]) {
    next = hex === null ? withoutColor(next, role) : withColor(next, role, hex);
  }
  return next;
}

/** A logo source an agent can read without receiving a 256 KB data URL. */
export function describeLogoSrc(src: string): string {
  const data = /^data:([^;,]+)/i.exec(src);
  if (data === null) return src.length > 300 ? `${src.slice(0, 300)}…` : src;
  return `${data[1] ?? 'data'} data URL, ${String(Math.round(src.length / 1024))} KB`;
}
