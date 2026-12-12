/**
 * Reads a user-picked logo file into a data URL, within the logo policy
 * (docs/logo-safety.md): at most `MAX_LOGO_BYTES`, rasters whose header
 * proves their type and at most `MAX_LOGO_DIMENSION` px a side, SVG through
 * core's allowlist sanitiser.
 */
import {
  MAX_LOGO_BYTES,
  MAX_LOGO_DIMENSION,
  rasterSize,
  sanitizeSvg,
  svgDataUrl,
  type LogoImageType,
} from '@right-label/core';

export { MAX_LOGO_BYTES, MAX_LOGO_DIMENSION };

const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};
const ALLOWED = new Set(Object.values(TYPES));
const NAMES: Readonly<Record<string, string>> = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/gif': 'GIF', 'image/webp': 'WebP' };

export type LogoFileResult =
  | { readonly ok: true; readonly src: string }
  | { readonly ok: false; readonly message: string };

/** The file's image type, trusting the extension only when the browser gives none. */
function typeOf(file: File): string | null {
  if (file.type !== '') return ALLOWED.has(file.type) ? file.type : null;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  return extension === undefined ? null : (TYPES[extension] ?? null);
}

function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject): void => {
    const reader = new FileReader();
    reader.addEventListener('load', (): void => {
      if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new Error('Unexpected reader result'));
    });
    reader.addEventListener('error', (): void => {
      reject(reader.error ?? new Error('Could not read the file'));
    });
    reader.readAsArrayBuffer(file);
  });
}

/** The SVG, sanitised, as a data URL; or why it cannot be used. */
function svgResult(bytes: Uint8Array): LogoFileResult {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, message: 'That SVG is not valid text. Export it again, or use a PNG.' };
  }
  const result = sanitizeSvg(text);
  if (!result.ok) return { ok: false, message: `That SVG can't be used. ${result.problems[0] ?? ''} Export it again, or use a PNG.` };
  return { ok: true, src: svgDataUrl(result.svg) };
}

/** Why a raster file cannot be used, or null. */
function rasterProblem(bytes: Uint8Array, type: string): string | null {
  const size = rasterSize(bytes, type as LogoImageType);
  if (size === null || size.width === 0 || size.height === 0) {
    return `That file is not a valid ${NAMES[type] ?? 'image'} image. Try another one.`;
  }
  if (size.width > MAX_LOGO_DIMENSION || size.height > MAX_LOGO_DIMENSION) {
    const limit = String(MAX_LOGO_DIMENSION);
    return `That image is ${String(size.width)} × ${String(size.height)} px. Logos can be up to ${limit} × ${limit} px.`;
  }
  return null;
}

function asDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject): void => {
    const reader = new FileReader();
    reader.addEventListener('load', (): void => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unexpected reader result'));
    });
    reader.addEventListener('error', (): void => {
      reject(reader.error ?? new Error('Could not read the file'));
    });
    reader.readAsDataURL(file);
  });
}

export async function readLogoFile(file: File): Promise<LogoFileResult> {
  const type = typeOf(file);
  if (type === null) return { ok: false, message: 'Use a PNG, JPEG, GIF, WebP or SVG image.' };
  if (file.size > MAX_LOGO_BYTES) {
    const kb = Math.ceil(file.size / 1024);
    return { ok: false, message: `That file is ${String(kb)} KB. Logos can be up to ${String(MAX_LOGO_BYTES / 1024)} KB.` };
  }
  try {
    const bytes = await readBytes(file);
    if (type === 'image/svg+xml') return svgResult(bytes);
    const problem = rasterProblem(bytes, type);
    if (problem !== null) return { ok: false, message: problem };
    // Re-type the blob so the data URL always carries the vetted image type.
    const src = await asDataUrl(new Blob([file], { type }));
    return { ok: true, src };
  } catch {
    return { ok: false, message: 'Could not read that file. Try another one.' };
  }
}
