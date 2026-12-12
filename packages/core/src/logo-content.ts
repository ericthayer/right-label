/**
 * Logo source policy, the content half: for `data:` sources, the decoded
 * bytes must be within `MAX_LOGO_BYTES`, really be the declared image type
 * (magic bytes), a raster within `MAX_LOGO_DIMENSION`, and an SVG must pass
 * `isSafeSvg`. DOM-free: runs in the studio, the extension and a product's
 * server. Not used by `compileTheme`, so it stays out of the runtime bundle.
 */
import { LOGO_DATA_URL, MAX_LOGO_BYTES, MAX_LOGO_DIMENSION, logoSrcProblem, type LogoImageType } from './logo-src.js';
import { isSafeSvg, sanitizeSvg } from './svg.js';

/** @internal Shared between Right Label packages; not covered by semver (docs/api.md). */
export interface DecodedDataUrl {
  readonly type: LogoImageType;
  readonly bytes: Uint8Array;
}

/** @internal Shared between Right Label packages; not covered by semver (docs/api.md). */
export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

export type LogoSrcResult =
  | { readonly ok: true; readonly src: string; readonly removed: readonly string[] }
  | { readonly ok: false; readonly problems: readonly string[] };

function percentDecode(text: string): Uint8Array | null {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? '';
    if (ch === '%') {
      const hex = text.slice(i + 1, i + 3);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) return null;
      bytes.push(Number.parseInt(hex, 16));
      i += 2;
    } else {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 0x80) bytes.push(code);
      else {
        const char = String.fromCodePoint(code);
        bytes.push(...encoder.encode(char));
        i += char.length - 1;
      }
    }
  }
  return Uint8Array.from(bytes);
}

function base64Decode(text: string): Uint8Array | null {
  const clean = text.replace(/%3D/gi, '=');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) return null;
  try {
    return Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

function base64Encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * The type and bytes of an image `data:` URL the policy accepts, or null.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function decodeDataUrl(src: string): DecodedDataUrl | null {
  const header = LOGO_DATA_URL.exec(src);
  if (header === null) return null;
  const type = `image/${(header[1] ?? '').toLowerCase()}` as LogoImageType;
  const body = src.slice(header[0].length);
  const bytes = header[3] !== undefined ? base64Decode(body) : percentDecode(body);
  return bytes === null ? null : { type, bytes };
}

/** A canonical base64 `data:` URL for SVG markup. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${base64Encode(new TextEncoder().encode(svg))}`;
}

const be16 = (b: Uint8Array, i: number): number => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const le16 = (b: Uint8Array, i: number): number => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, i: number): number => le16(b, i) | ((b[i + 2] ?? 0) << 16);
const be32 = (b: Uint8Array, i: number): number => be16(b, i) * 0x10000 + be16(b, i + 2);
const ascii = (b: Uint8Array, i: number, n: number): string => String.fromCharCode(...b.subarray(i, i + n));

function jpegSize(b: Uint8Array): ImageSize | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xff) {
      i++;
      continue;
    }
    // SOF0–SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: be16(b, i + 5), width: be16(b, i + 7) };
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    i += 2 + be16(b, i + 2);
  }
  return null;
}

function webpSize(b: Uint8Array): ImageSize | null {
  switch (ascii(b, 12, 4)) {
    case 'VP8 ':
      return b.length >= 30 ? { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff } : null;
    case 'VP8L': {
      if (b.length < 25 || b[20] !== 0x2f) return null;
      const [b1, b2, b3, b4] = [b[21] ?? 0, b[22] ?? 0, b[23] ?? 0, b[24] ?? 0];
      return { width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
    }
    case 'VP8X':
      return b.length >= 30 ? { width: 1 + le24(b, 24), height: 1 + le24(b, 27) } : null;
    default:
      return null;
  }
}

/**
 * The pixel size of a raster image, read from its header, or null when the
 * bytes are not a well-formed `type` image (so a mislabelled file, an HTML or
 * SVG page saved as `.png`, is caught here).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function rasterSize(bytes: Uint8Array, type: LogoImageType): ImageSize | null {
  const b = bytes;
  switch (type) {
    case 'image/png':
      return b.length >= 24 && ascii(b, 1, 3) === 'PNG' && b[0] === 0x89 && ascii(b, 12, 4) === 'IHDR'
        ? { width: be32(b, 16), height: be32(b, 20) }
        : null;
    case 'image/gif':
      return b.length >= 10 && /^GIF8[79]a$/.test(ascii(b, 0, 6)) ? { width: le16(b, 6), height: le16(b, 8) } : null;
    case 'image/jpeg':
      return b[0] === 0xff && b[1] === 0xd8 ? jpegSize(b) : null;
    case 'image/webp':
      return ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP' ? webpSize(b) : null;
    case 'image/svg+xml':
      return null;
  }
}

const NAMES: Readonly<Record<LogoImageType, string>> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/gif': 'GIF',
  'image/webp': 'WebP',
  'image/svg+xml': 'SVG',
};

/**
 * Size and type checks shared by `checkLogoBytes` callers. Null when fine.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function logoBytesProblem(bytes: Uint8Array, type: LogoImageType): string | null {
  if (bytes.length > MAX_LOGO_BYTES) {
    return `The logo is ${String(Math.ceil(bytes.length / 1024))} KB; the limit is ${String(MAX_LOGO_BYTES / 1024)} KB.`;
  }
  if (type === 'image/svg+xml') return null;
  const size = rasterSize(bytes, type);
  if (size === null || size.width === 0 || size.height === 0) return `The logo is not a valid ${NAMES[type]} image.`;
  if (size.width > MAX_LOGO_DIMENSION || size.height > MAX_LOGO_DIMENSION) {
    return `The logo is ${String(size.width)} × ${String(size.height)} px; the limit is ${String(MAX_LOGO_DIMENSION)} × ${String(MAX_LOGO_DIMENSION)} px.`;
  }
  return null;
}

function svgText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Every reason `src` breaks the logo policy, including its content; empty
 * when it is acceptable as stored. Never repairs (see `sanitizeLogoSrc`).
 */
export function logoSrcProblems(src: unknown): string[] {
  const problem = logoSrcProblem(src);
  if (problem !== null) return [problem];
  if (typeof src !== 'string' || !/^data:/i.test(src)) return [];
  const decoded = decodeDataUrl(src);
  if (decoded === null) return ['The logo data URL is not correctly encoded.'];
  const bytesProblem = logoBytesProblem(decoded.bytes, decoded.type);
  if (bytesProblem !== null) return [bytesProblem];
  if (decoded.type !== 'image/svg+xml') return [];
  const text = svgText(decoded.bytes);
  if (text === null) return ['The logo SVG is not valid UTF-8 text.'];
  return [...isSafeSvg(text).problems];
}

/**
 * Brings a logo source within the policy where that is possible: an SVG
 * `data:` URL is sanitised and re-encoded; every other source is checked as
 * is. For sources that did not come through the studio's upload (a captured
 * page logo, a spec from an API).
 */
export function sanitizeLogoSrc(src: unknown): LogoSrcResult {
  const problem = logoSrcProblem(src);
  if (problem !== null || typeof src !== 'string') return { ok: false, problems: [problem ?? 'The logo source must be a string.'] };
  const decoded = /^data:/i.test(src) ? decodeDataUrl(src) : null;
  if (decoded?.type !== 'image/svg+xml') {
    const problems = logoSrcProblems(src);
    return problems.length === 0 ? { ok: true, src, removed: [] } : { ok: false, problems };
  }
  const bytesProblem = logoBytesProblem(decoded.bytes, decoded.type);
  if (bytesProblem !== null) return { ok: false, problems: [bytesProblem] };
  const text = svgText(decoded.bytes);
  if (text === null) return { ok: false, problems: ['The logo SVG is not valid UTF-8 text.'] };
  const result = sanitizeSvg(text);
  if (!result.ok) return { ok: false, problems: result.problems };
  const out = svgDataUrl(result.svg);
  const problems = logoSrcProblems(out);
  return problems.length === 0 ? { ok: true, src: out, removed: result.removed } : { ok: false, problems };
}
