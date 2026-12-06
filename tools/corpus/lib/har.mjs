// @ts-check
/**
 * Makes a recorded HAR replayable. Two things recorded live cannot be served
 * back by `routeFromHAR`, because live they depended on cookies:
 *
 * - redirect cycles (a 307 to the same URL that sets a cookie, tracking pixels
 *   bouncing between two hosts until a cookie test passes): replayed without
 *   cookies they loop forever, so `load` never fires or navigation fails;
 * - entries with status -1 (requests cancelled while recording).
 *
 * Both are dropped, so those requests abort (`notFound: 'abort'`) on replay.
 * Response headers are tidied as well: `Critical-CH` (makes Chromium restart
 * the navigation for a client hint) and hop-by-hop headers are removed, and a
 * value holding several lines (duplicate headers merged by the recorder, e.g.
 * `Connection: close\nkeep-alive`) is split, since `route.fulfill` stalls the
 * request on a header value containing a newline.
 */
const DROP_HEADERS = new Set(['critical-ch', 'connection', 'keep-alive', 'transfer-encoding']);
import { readFileSync, writeFileSync } from 'node:fs';

/** @param {string} harPath @returns {{ dropped: number }} */
export function sanitizeHar(harPath) {
  const har = JSON.parse(readFileSync(harPath, 'utf8'));
  /** @type {any[]} */
  const entries = har.log.entries;
  /** @type {Map<string, string>} */
  const redirects = new Map();
  for (const e of entries) {
    const target = e.response.redirectURL;
    if (e.response.status >= 300 && e.response.status < 400 && target) {
      redirects.set(e.request.url, new URL(target, e.request.url).href);
    }
  }
  /** URLs whose redirect chain comes back to a URL already on it. */
  const cyclic = new Set();
  for (const start of redirects.keys()) {
    const seen = [start];
    let next = redirects.get(start);
    while (next !== undefined) {
      const at = seen.indexOf(next);
      if (at >= 0) {
        seen.slice(at).forEach((url) => cyclic.add(url));
        break;
      }
      seen.push(next);
      next = redirects.get(next);
    }
  }
  const kept = entries.filter((e) => {
    if (e.response.status === -1) return false;
    const redirect = e.response.status >= 300 && e.response.status < 400;
    return !(redirect && cyclic.has(e.request.url));
  });
  for (const e of kept) {
    e.response.headers = e.response.headers
      .filter((/** @type {{ name: string }} */ h) => !DROP_HEADERS.has(h.name.toLowerCase()))
      .flatMap((/** @type {{ name: string, value: string }} */ h) =>
        h.value.includes('\n') ? h.value.split('\n').map((value) => ({ name: h.name, value })) : [h],
      );
  }
  har.log.entries = kept;
  writeFileSync(harPath, JSON.stringify(har));
  return { dropped: entries.length - kept.length };
}
