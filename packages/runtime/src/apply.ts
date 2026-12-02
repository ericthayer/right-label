import type { ContrastWarning, ThemeSpec, TokenMap } from '@right-label/core';
import type { DetectOptions } from '@right-label/detect';

export interface ApplyOptions extends DetectOptions {
  /** Pinned map. When omitted the runtime detects one on the fly (auto mode). */
  readonly tokenMap?: TokenMap;
  /** Defaults to the current document. */
  readonly root?: Document;
  /** Re-apply after host re-renders and stylesheet changes. Default true. */
  readonly observe?: boolean;
}

export interface ThemeHandle {
  /** Token map in use, detected or pinned. */
  readonly tokenMap: TokenMap;
  readonly warnings: readonly ContrastWarning[];
  /** Swap to a new spec without re-detecting. */
  update(spec: ThemeSpec): void;
  /** Remove every override and restore the host's own branding. */
  remove(): void;
}

/** Applies a theme to a live page. Resolves once the first paint is themed. */
export function applyTheme(_spec: ThemeSpec, _options: ApplyOptions = {}): Promise<ThemeHandle> {
  throw new Error('not implemented: applyTheme');
}
