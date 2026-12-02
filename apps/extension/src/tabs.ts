/**
 * Tab and host-permission helpers shared by the side panel and the service
 * worker. The extension holds no static host permissions: access to a page
 * comes from `activeTab` (the tab the toolbar icon was clicked on) or from an
 * origin the user granted through `optional_host_permissions`.
 */

export type RestrictedReason = 'browser-page' | 'web-store' | 'file' | 'unsupported-scheme';

export type TabTarget =
  /** The URL is hidden from us: no access to this tab at all (yet). */
  | { readonly kind: 'unknown' }
  /** Extensions can never (or not by this route) script this page. */
  | { readonly kind: 'restricted'; readonly reason: RestrictedReason }
  /** An http(s) page. `pattern` is the match pattern to check or request. */
  | { readonly kind: 'site'; readonly origin: string; readonly pattern: string };

const BROWSER_SCHEMES: readonly string[] = [
  'chrome:',
  'chrome-extension:',
  'chrome-untrusted:',
  'devtools:',
  'edge:',
  'about:',
  'view-source:',
  'chrome-search:',
];

function isWebStore(url: URL): boolean {
  if (url.hostname === 'chromewebstore.google.com') return true;
  return url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore');
}

export function classifyUrl(url: string | undefined): TabTarget {
  if (url === undefined || url === '') return { kind: 'unknown' };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: 'restricted', reason: 'unsupported-scheme' };
  }
  if (parsed.protocol === 'file:') return { kind: 'restricted', reason: 'file' };
  if (BROWSER_SCHEMES.includes(parsed.protocol)) return { kind: 'restricted', reason: 'browser-page' };
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { kind: 'restricted', reason: 'unsupported-scheme' };
  }
  if (isWebStore(parsed)) return { kind: 'restricted', reason: 'web-store' };
  // Host permission patterns carry no port; storage is keyed by the full origin.
  return { kind: 'site', origin: parsed.origin, pattern: `${parsed.protocol}//${parsed.hostname}/*` };
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

/** True when the user has granted persistent access to this origin. */
export async function hasOriginPermission(pattern: string): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/**
 * Asks the user for persistent access to one origin. Must be called
 * synchronously from a user gesture: nothing may be awaited before it.
 */
export async function requestOriginPermission(pattern: string): Promise<boolean> {
  try {
    return await chrome.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}
