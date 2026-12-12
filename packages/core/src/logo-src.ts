/**
 * Logo source policy, the cheap half: which strings may be a `LogoAsset.src`
 * at all. String checks only (plus `URL`), so `compileTheme` can enforce it on
 * every render in the runtime and the server. The content checks (decoded
 * size, image sniffing, SVG safety) live in `logo-content.ts`.
 *
 * Accepted:
 * - `https:` URLs (no credentials); `http:` only for loopback hosts
 *   (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`), for development;
 * - same-origin relative paths (`/brand/logo.svg`, `assets/logo.png`), never
 *   protocol-relative (`//host/…`) or with backslashes;
 * - `data:image/(png|jpeg|gif|webp|svg+xml)` URLs.
 *
 * Everything else (`javascript:`, `data:text/html`, `blob:`, `file:`, plain
 * `http:` …) is rejected.
 */

/** Largest logo file, in bytes, after decoding. */
export const MAX_LOGO_BYTES = 256 * 1024;
/** Largest raster logo width or height, in pixels. */
export const MAX_LOGO_DIMENSION = 2048;
/** Longest `src` string: a percent-encoded SVG can take up to 3 characters a byte. */
export const MAX_LOGO_SRC_LENGTH = 3 * MAX_LOGO_BYTES + 256;

export const LOGO_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'] as const;
export type LogoImageType = (typeof LOGO_IMAGE_TYPES)[number];

/**
 * `data:image/<type>[;param=value…][;base64],` — the header, captured.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export const LOGO_DATA_URL = /^data:image\/(png|jpeg|gif|webp|svg\+xml)((?:;[A-Za-z0-9._+-]+=[A-Za-z0-9._+-]+)*)(;base64)?,/i;

const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/;
const UNSAFE_CHARS = /[\u0000- \u007f\\]/;
const LOOPBACK = /^(localhost|[a-z0-9-]+\.localhost|127\.0\.0\.1|\[::1\])$/i;
const PROBE_BASE = 'https://right-label.invalid/';

/** Why `src` is not an acceptable logo source, or null when it is. Checks the string only. */
export function logoSrcProblem(src: unknown): string | null {
  if (typeof src !== 'string') return 'The logo source must be a string.';
  if (src === '') return 'The logo source is empty.';
  if (src.length > MAX_LOGO_SRC_LENGTH) return `The logo source is longer than ${String(MAX_LOGO_SRC_LENGTH)} characters.`;
  if (/^data:/i.test(src)) {
    if (/[\u0000-\u001f\u007f]/.test(src)) return 'The logo data URL contains control characters.';
    return LOGO_DATA_URL.test(src)
      ? null
      : 'Logo data URLs must be a PNG, JPEG, GIF, WebP or SVG image (data:image/png, …/jpeg, …/gif, …/webp or …/svg+xml).';
  }
  if (UNSAFE_CHARS.test(src)) return 'The logo URL contains whitespace, control characters or backslashes.';
  const scheme = SCHEME.exec(src)?.[1]?.toLowerCase();
  if (scheme === undefined) {
    if (src.startsWith('//')) return 'Logo paths must be on the same origin: protocol-relative URLs (//host/…) are not allowed.';
    try {
      // A relative path must stay on the page's own origin.
      return new URL(src, PROBE_BASE).origin === new URL(PROBE_BASE).origin ? null : 'The logo path leaves the page origin.';
    } catch {
      return 'The logo path is not a valid URL.';
    }
  }
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return 'The logo URL is not a valid URL.';
  }
  if (url.username !== '' || url.password !== '') return 'Logo URLs must not contain a user name or password.';
  if (url.protocol === 'https:') return null;
  if (url.protocol === 'http:' && LOOPBACK.test(url.hostname)) return null;
  return `Logo URLs must use https: (got ${scheme}:).`;
}

/** True when `src` passes `logoSrcProblem`. */
export function isLogoSrc(src: unknown): src is string {
  return logoSrcProblem(src) === null;
}
