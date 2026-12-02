import type { ThemeSpec, TokenMap } from '@right-label/core';

/** Side panel -> content script. */
export type PanelMessage =
  | { readonly type: 'detect' }
  | { readonly type: 'apply'; readonly spec: ThemeSpec }
  | { readonly type: 'remove' };

/** Content script -> side panel. */
export type ContentMessage =
  | { readonly type: 'detected'; readonly tokenMap: TokenMap }
  | { readonly type: 'error'; readonly message: string };

/** Content script -> service worker, for stylesheets the page cannot read. */
export interface FetchStylesheetRequest {
  readonly type: 'fetch-stylesheet';
  readonly href: string;
}
