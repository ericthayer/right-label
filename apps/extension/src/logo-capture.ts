/**
 * Finds the page's top-ranked header logo and turns it into something the
 * side panel can show and store: a `data:` URL where the page lets us read
 * the bytes (same origin, or CORS), otherwise the image's http(s) URL.
 */
import type { LogoSlot, TokenMap } from '@right-label/core';

export const MAX_CAPTURE_BYTES = 512 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']);
const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i;
const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/;

/** True for http(s) URLs and raster/SVG data URLs: the only logo sources the panel accepts. */
export function isImageSrc(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2_000_000) return false;
  if (/^data:/i.test(value)) return DATA_IMAGE.test(value);
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

function headerSlot(tokenMap: TokenMap): LogoSlot | null {
  // Slots arrive ranked best first.
  return tokenMap.logoSlots.find((slot) => slot.kind === 'header') ?? null;
}

function query(doc: Document, selector: string): Element | null {
  try {
    return doc.querySelector(selector);
  } catch {
    return null;
  }
}

function absolute(doc: Document, url: string): string | null {
  try {
    return new URL(url, doc.baseURI).href;
  } catch {
    return null;
  }
}

/** The slot's image as a URL, before any fetching. */
function sourceOf(doc: Document, slot: LogoSlot, element: Element): string | null {
  switch (slot.technique) {
    case 'img':
      if (!(element instanceof HTMLImageElement)) return null;
      return absolute(doc, element.currentSrc || element.src);
    case 'link-icon':
      return element instanceof HTMLLinkElement ? absolute(doc, element.href) : null;
    case 'background-image': {
      const view = doc.defaultView;
      const match = view === null ? null : CSS_URL.exec(view.getComputedStyle(element).backgroundImage);
      return match?.[2] ? absolute(doc, match[2]) : null;
    }
    case 'inline-svg': {
      const markup = new XMLSerializer().serializeToString(element);
      return markup.length > MAX_CAPTURE_BYTES ? null : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    }
    case 'text':
      // A text wordmark has no image to capture.
      return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject): void => {
    const reader = new FileReader();
    reader.addEventListener('load', (): void => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unexpected reader result'));
    });
    reader.addEventListener('error', (): void => {
      reject(reader.error ?? new Error('Could not read the image'));
    });
    reader.readAsDataURL(blob);
  });
}

/** Inlines an http(s) image when the page may read it; null when it may not. */
async function inline(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(url, { credentials: 'same-origin' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const type = blob.type.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!IMAGE_TYPES.has(type) || blob.size > MAX_CAPTURE_BYTES) return null;
    return await blobToDataUrl(new Blob([blob], { type }));
  } catch {
    return null; // cross-origin without CORS, network failure
  }
}

/** The header logo as an image URL, or null when the page has none we can use. */
export async function captureHeaderLogo(
  doc: Document,
  tokenMap: TokenMap,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const slot = headerSlot(tokenMap);
  const element = slot === null ? null : query(doc, slot.selector);
  if (slot === null || element === null) return null;
  const source = sourceOf(doc, slot, element);
  if (source === null || !isImageSrc(source)) return null;
  if (source.startsWith('data:')) return source;
  return (await inline(source, fetchImpl)) ?? source;
}
