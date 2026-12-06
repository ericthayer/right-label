import { isThemeSpec, isTokenMap, type ContrastWarning, type ThemeSpec, type TokenMap } from '@right-label/core';
import { isImageSrc } from './logo-capture.js';

/**
 * Side panel or service worker -> content script, sent with
 * `chrome.tabs.sendMessage`. Each request gets exactly one `ContentMessage`
 * back through `sendResponse`, so the port itself correlates the pair.
 */
export type PanelMessage =
  | { readonly type: 'ping' }
  | { readonly type: 'detect' }
  | { readonly type: 'apply'; readonly spec: ThemeSpec }
  | { readonly type: 'remove' }
  /** The page's top-ranked header logo, for the studio's "Current" tile and "Capture from site". */
  | { readonly type: 'capture-logo' };

/** Content script -> requester, as the response to a `PanelMessage`. */
export type ContentMessage =
  | { readonly type: 'pong' }
  | { readonly type: 'detected'; readonly tokenMap: TokenMap }
  | { readonly type: 'applied'; readonly warnings: readonly ContrastWarning[] }
  | { readonly type: 'removed' }
  /** `src` is a data URL or an http(s) URL; null when the page has no usable logo. */
  | { readonly type: 'logo'; readonly src: string | null }
  | { readonly type: 'error'; readonly message: string };

/** Content script -> service worker, for stylesheets the page cannot read. */
export interface FetchStylesheetRequest {
  readonly type: 'fetch-stylesheet';
  readonly href: string;
}

export type FetchStylesheetErrorCode =
  | 'forbidden-sender'
  | 'invalid-request'
  | 'invalid-url'
  | 'network'
  | 'http-status'
  | 'too-large'
  | 'not-css';

/** Service worker -> content script, as the response to a `FetchStylesheetRequest`. */
export type FetchStylesheetResponse =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: FetchStylesheetErrorCode; readonly message: string };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : 'Unknown error';
}

export function isPanelMessage(value: unknown): value is PanelMessage {
  if (!isRecord(value)) return false;
  switch (value['type']) {
    case 'ping':
    case 'detect':
    case 'remove':
    case 'capture-logo':
      return true;
    case 'apply':
      return isThemeSpec(value['spec']);
    default:
      return false;
  }
}

/** A `detected` reply is only accepted with a structurally valid token map. */
export function isContentMessage(value: unknown): value is ContentMessage {
  if (!isRecord(value)) return false;
  switch (value['type']) {
    case 'pong':
    case 'removed':
      return true;
    case 'detected':
      return isTokenMap(value['tokenMap']);
    case 'applied':
      return Array.isArray(value['warnings']);
    case 'logo':
      return value['src'] === null || isImageSrc(value['src']);
    case 'error':
      return typeof value['message'] === 'string';
    default:
      return false;
  }
}

export function isFetchStylesheetRequest(value: unknown): value is FetchStylesheetRequest {
  return isRecord(value) && value['type'] === 'fetch-stylesheet' && typeof value['href'] === 'string';
}

export function isFetchStylesheetResponse(value: unknown): value is FetchStylesheetResponse {
  if (!isRecord(value)) return false;
  if (value['ok'] === true) return typeof value['text'] === 'string';
  return value['ok'] === false && typeof value['error'] === 'string' && typeof value['message'] === 'string';
}
