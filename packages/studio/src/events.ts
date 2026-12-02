import type { ThemeSpec } from '@right-label/core';

/** Fired on every edit, for live preview. */
export type ThemeChangeEvent = CustomEvent<{ readonly spec: ThemeSpec }>;
/** Fired when the user commits. The host persists the spec. */
export type ThemeSaveEvent = CustomEvent<{ readonly spec: ThemeSpec }>;

export interface StudioEventMap {
  'theme-change': ThemeChangeEvent;
  'theme-save': ThemeSaveEvent;
}
