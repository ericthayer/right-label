import type { CompiledTheme, ThemeSpec, TokenMap } from './types.js';

export interface CompileOptions {
  /** Minimum text contrast. Defaults to WCAG AA, 4.5. */
  readonly minContrast?: number;
  /** `warn` reports failing pairs; `fix` also corrects them. Default `fix`. */
  readonly contrastMode?: 'warn' | 'fix';
}

/** Turns brand intent plus a host token map into an override stylesheet. */
export function compileTheme(
  _spec: ThemeSpec,
  _tokenMap: TokenMap,
  _options: CompileOptions = {},
): CompiledTheme {
  throw new Error('not implemented: compileTheme');
}
