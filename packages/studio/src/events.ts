import type { ThemeSpec } from '@right-label/core';

/** Fired on every edit (coalesced to one per animation frame), for live preview. */
export type ThemeChangeEvent = CustomEvent<{ readonly spec: ThemeSpec }>;
/** Fired when the user commits. The host persists the spec. */
export type ThemeSaveEvent = CustomEvent<{ readonly spec: ThemeSpec }>;
/** Fired by the Export button. The host serialises or downloads the spec. */
export type ThemeExportEvent = CustomEvent<{ readonly spec: ThemeSpec }>;
/**
 * Fired by "Capture from site" (shown only when the host sets `canCapture`).
 * The host finds the page's logo and sets it back through `spec`.
 */
export type LogoCaptureEvent = CustomEvent<null>;

export interface StudioEventMap {
  'theme-change': ThemeChangeEvent;
  'theme-save': ThemeSaveEvent;
  'theme-export': ThemeExportEvent;
  'logo-capture': LogoCaptureEvent;
}

export type StudioEventType = keyof StudioEventMap;
