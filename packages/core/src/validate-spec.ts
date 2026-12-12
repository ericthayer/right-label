/**
 * The full gate for a ThemeSpec about to be stored or published: structure
 * (`isThemeSpec`) plus the logo policy, content included (`logoSrcProblems`).
 * Separate from `validate.ts` so the runtime, which only needs the structural
 * check, does not bundle the SVG checker.
 */
import { logoSrcProblems } from './logo-content.js';
import type { ThemeSpec } from './types.js';
import { isThemeSpec } from './validate.js';

export type ThemeSpecValidation =
  | { readonly ok: true; readonly spec: ThemeSpec }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Validates untrusted input as a ThemeSpec, with a message per problem, e.g.
 * `logos.header.src: Logo URLs must use https: (got http:).`
 */
export function validateThemeSpec(value: unknown): ThemeSpecValidation {
  if (!isThemeSpec(value)) {
    return {
      ok: false,
      errors: ['Not a ThemeSpec: it needs version 1, a name, colors by known role and logos by known slot, each with a src.'],
    };
  }
  const errors: string[] = [];
  for (const [kind, asset] of Object.entries(value.logos)) {
    if (asset === undefined) continue;
    for (const problem of logoSrcProblems(asset.src)) errors.push(`logos.${kind}.src: ${problem}`);
    if (asset.alt !== undefined && typeof asset.alt !== 'string') errors.push(`logos.${kind}.alt: must be a string.`);
  }
  return errors.length === 0 ? { ok: true, spec: value } : { ok: false, errors };
}
