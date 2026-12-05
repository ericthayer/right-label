/** Reads a user-picked logo file into a data URL, with the studio's limits. */

export const MAX_LOGO_BYTES = 512 * 1024;

const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};
const ALLOWED = new Set(Object.values(TYPES));

export type LogoFileResult =
  | { readonly ok: true; readonly src: string }
  | { readonly ok: false; readonly message: string };

/** The file's image type, trusting the extension only when the browser gives none. */
function typeOf(file: File): string | null {
  if (file.type !== '') return ALLOWED.has(file.type) ? file.type : null;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  return extension === undefined ? null : (TYPES[extension] ?? null);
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
    return { ok: false, message: `That file is ${String(kb)} KB. Logos can be up to 512 KB.` };
  }
  try {
    // Re-type the blob so the data URL always carries the vetted image type.
    const src = await asDataUrl(new Blob([file], { type }));
    return { ok: true, src };
  } catch {
    return { ok: false, message: 'Could not read that file. Try another one.' };
  }
}
