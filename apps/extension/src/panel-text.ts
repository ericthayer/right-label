/** Side panel copy and small pure helpers for `PanelController`. */
import { isThemeSpec, type ThemeSpec } from '@right-label/core';
import { isRecord } from './messages.js';
import type { RestrictedReason } from './tabs.js';

export const RESTRICTED_TEXT: Readonly<Record<RestrictedReason, string>> = {
  'browser-page': 'Browser pages cannot be themed. Switch to a tab with a website.',
  'web-store': 'The Chrome Web Store cannot be themed. Switch to a tab with a website.',
  file: 'Local files are not supported. Open the page from a web server instead.',
  'unsupported-scheme': 'This kind of page cannot be themed. Switch to a tab with a website.',
};

export const UNKNOWN_TEXT =
  'Right Label has no access to this tab. Click the Right Label toolbar icon while on this tab to use it here. ' +
  'Browser pages such as settings or the Chrome Web Store cannot be themed.';

/** Host name for the header chip, e.g. `app.example.com`. */
export function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

/** The spec carried by a studio event, when it is a valid ThemeSpec. */
export function specFromEvent(event: Event): ThemeSpec | null {
  if (!(event instanceof CustomEvent)) return null;
  const detail: unknown = event.detail;
  if (!isRecord(detail)) return null;
  const spec = detail['spec'];
  return isThemeSpec(spec) ? spec : null;
}
