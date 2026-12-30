/**
 * Node-side copies of stylesheets the page cannot read (cross-origin without
 * CORS). The page never gets a fetch function: the CLI asks it which sheets it
 * could not read, fetches those itself under the rules below, and hands the
 * texts back. A page script can still list any URL, so every fetch is limited
 * to what that script could already read from the open web:
 *
 * - http(s) only, no cookies, no redirects;
 * - the response must be `text/css` and under the size cap;
 * - private, loopback, link-local and other non-public addresses are refused,
 *   checked on the address actually connected to (no DNS rebinding), unless the
 *   host is one the user named on the command line.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** Address ranges a page must not reach through the CLI. */
const BLOCKED = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  // Inside 2000::/3, but they carry an IPv4 address that may be private.
  ['2001::', 32], // Teredo
  ['2002::', 16], // 6to4
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv6');
}

const GLOBAL_UNICAST = new BlockList();
GLOBAL_UNICAST.addSubnet('2000::', 3, 'ipv6');

/** True for any address that is not plainly public. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return BLOCKED.check(address, 'ipv4');
  if (family !== 6) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped?.[1] !== undefined) return BLOCKED.check(mapped[1], 'ipv4');
  // Only global unicast is public; the rest (loopback, unique local, NAT64, IPv4-compatible …) is not.
  return !GLOBAL_UNICAST.check(address, 'ipv6') || BLOCKED.check(address, 'ipv6');
}

/** Host names as URLs spell them, so `[::1]` and `::1` compare equal. */
function bareHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

export interface StylesheetFetcher {
  /** The sheet's text, or null when it may not or cannot be fetched. Never rejects. */
  (href: string): Promise<string | null>;
}

export interface FetchLimits {
  /** The whole download, first byte to last; a slow drip does not extend it. */
  readonly timeoutMs?: number;
}

/**
 * Builds the fetcher for one CLI run. `trustedUrls` are the URLs the user
 * named; their hosts may be private (a local dev server is the common case).
 */
export function createStylesheetFetcher(trustedUrls: readonly string[], limits: FetchLimits = {}): StylesheetFetcher {
  const timeoutMs = limits.timeoutMs ?? TIMEOUT_MS;
  const trusted = new Set<string>();
  for (const url of trustedUrls) {
    try {
      trusted.add(bareHost(new URL(url).hostname));
    } catch {
      // Not a URL: trusts nothing.
    }
  }

  const guardedLookup: LookupFunction = (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
      if (error) return callback(error, '', 0);
      const allowed = addresses.filter((entry) => !isBlockedAddress(entry.address));
      const first = allowed[0];
      if (first === undefined) return callback(new Error(`${hostname} resolves to a non-public address`), '', 0);
      if (options.all === true) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, allowed);
      return callback(null, first.address, first.family);
    });
  };

  return (href) =>
    new Promise<string | null>((resolve) => {
      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return resolve(null);
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return resolve(null);
      if (url.username !== '' || url.password !== '') return resolve(null);
      const host = bareHost(url.hostname);
      const isTrusted = trusted.has(host);
      if (!isTrusted && isIP(host) !== 0 && isBlockedAddress(host)) return resolve(null);

      const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
      const request = send(
        url,
        {
          method: 'GET',
          headers: { accept: 'text/css' },
          ...(isTrusted ? {} : { lookup: guardedLookup }),
        },
        (response: IncomingMessage) => {
          const status = response.statusCode ?? 0;
          const type = String(response.headers['content-type'] ?? '');
          // Redirects are refused, not followed: the target could be anything.
          if (status < 200 || status >= 300 || !/^\s*text\/css\b/i.test(type)) {
            response.resume();
            return resolve(null);
          }
          const chunks: Buffer[] = [];
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_BYTES) {
              request.destroy();
              resolve(null);
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () => resolve(size > MAX_BYTES ? null : Buffer.concat(chunks).toString('utf8')));
          response.on('error', () => resolve(null));
        },
      );
      const timer = setTimeout(() => {
        request.destroy();
        resolve(null);
      }, timeoutMs);
      request.on('close', () => clearTimeout(timer));
      request.on('error', () => resolve(null));
      request.end();
    });
}
