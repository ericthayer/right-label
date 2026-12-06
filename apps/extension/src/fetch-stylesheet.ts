import {
  errorText,
  isFetchStylesheetRequest,
  type FetchStylesheetErrorCode,
  type FetchStylesheetResponse,
} from './messages.js';

/** Hard cap on a fetched stylesheet, checked while streaming. */
export const MAX_STYLESHEET_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

/** Content types a `.css` URL may carry when the server does not say text/css. */
const GENERIC_TYPES: readonly string[] = ['', 'text/plain', 'application/octet-stream'];

function fail(error: FetchStylesheetErrorCode, message: string): FetchStylesheetResponse {
  return { ok: false, error, message };
}

function parseHttpUrl(value: string | undefined): URL | null {
  if (value === undefined) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/**
 * Only this extension's content script, running in a web page inside a tab,
 * may use the bridge. Extension pages (which also have `sender.tab` when
 * opened in a tab), other extensions and tab-less contexts are refused.
 */
export function isTrustedContentSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if (typeof sender.tab?.id !== 'number') return false;
  return parseHttpUrl(sender.url) !== null;
}

function looksLikeCss(url: URL, contentType: string | null): boolean {
  const mime = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime === 'text/css') return true;
  return url.pathname.toLowerCase().endsWith('.css') && GENERIC_TYPES.includes(mime);
}

/** Reads the body as UTF-8, or returns null once it exceeds `limit` bytes. */
async function readCapped(response: Response, limit: number): Promise<string | null> {
  if (response.body === null) {
    const buffer = await response.arrayBuffer();
    return buffer.byteLength > limit ? null : new TextDecoder().decode(buffer);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Service-worker side of the `fetchStylesheet` bridge. Never throws; every
 * failure is a typed error the content script can report.
 */
export async function handleFetchStylesheet(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchStylesheetResponse> {
  if (!isTrustedContentSender(sender)) {
    return fail('forbidden-sender', 'Only the Right Label content script may fetch stylesheets.');
  }
  if (!isFetchStylesheetRequest(message)) return fail('invalid-request', 'Malformed request.');
  const url = parseHttpUrl(message.href);
  if (url === null) return fail('invalid-url', 'Only http(s) stylesheet URLs can be fetched.');

  try {
    const response = await fetchImpl(url.href, {
      credentials: 'omit',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return fail('http-status', `The server answered ${String(response.status)}.`);
    // A redirect must not smuggle the request to another scheme.
    const finalUrl = response.url === '' ? url : parseHttpUrl(response.url);
    if (finalUrl === null) return fail('invalid-url', 'The stylesheet redirected to a non-http(s) URL.');
    if (!looksLikeCss(finalUrl, response.headers.get('content-type'))) {
      return fail('not-css', 'The response is not a CSS stylesheet.');
    }
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > MAX_STYLESHEET_BYTES) {
      await response.body?.cancel();
      return fail('too-large', 'The stylesheet is larger than 5 MB.');
    }
    const text = await readCapped(response, MAX_STYLESHEET_BYTES);
    if (text === null) return fail('too-large', 'The stylesheet is larger than 5 MB.');
    return { ok: true, text };
  } catch (error) {
    return fail('network', errorText(error));
  }
}
