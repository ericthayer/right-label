// @ts-check
/**
 * Node side of the `fetchStylesheet` bridge. Mirrors the extension's service
 * worker (apps/extension/src/fetch-stylesheet.ts): http(s) only, no
 * credentials, 15 s timeout, 5 MB cap, text/css (or a .css URL served as a
 * generic type). In replay mode it answers from the recorded HAR instead, so
 * a replay never touches the network.
 */
import { readFileSync } from 'node:fs';

const MAX_BYTES = 5 * 1024 * 1024;
const GENERIC = ['', 'text/plain', 'application/octet-stream'];

/** @param {URL} url @param {string | null | undefined} type */
function looksLikeCss(url, type) {
  const mime = (type ?? '').split(';')[0].trim().toLowerCase();
  return mime === 'text/css' || (url.pathname.toLowerCase().endsWith('.css') && GENERIC.includes(mime));
}

/** @param {string} href */
function httpUrl(href) {
  const url = new URL(href);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('invalid-url: only http(s)');
  return url;
}

/** Live: fetch from Node. */
export async function fetchLive(/** @type {string} */ href) {
  const url = httpUrl(href);
  const response = await fetch(url, { redirect: 'follow', credentials: 'omit', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`http-status: ${response.status}`);
  if (!looksLikeCss(new URL(response.url || url.href), response.headers.get('content-type'))) throw new Error('not-css');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_BYTES) throw new Error('too-large');
  return new TextDecoder().decode(buffer);
}

/** Replay: answer from the HAR file; unknown URLs fail like a network error. */
export function harFetcher(/** @type {string} */ harPath) {
  /** @type {Map<string, any> | null} */
  let index = null;
  return async (/** @type {string} */ href) => {
    const url = httpUrl(href);
    if (!index) {
      index = new Map();
      for (const entry of JSON.parse(readFileSync(harPath, 'utf8')).log.entries) {
        if (entry.request.method === 'GET' && entry.response.status === 200) index.set(entry.request.url, entry.response);
      }
    }
    const response = index.get(url.href);
    if (!response) throw new Error('network: not in HAR');
    const { content } = response;
    if (!looksLikeCss(url, content.mimeType)) throw new Error('not-css');
    const text = content.encoding === 'base64' ? Buffer.from(content.text ?? '', 'base64').toString('utf8') : (content.text ?? '');
    if (text.length > MAX_BYTES) throw new Error('too-large');
    return text;
  };
}
