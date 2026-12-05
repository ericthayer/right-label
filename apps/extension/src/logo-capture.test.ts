import type { LogoSlot, TokenMap } from '@right-label/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureHeaderLogo, isImageSrc, MAX_CAPTURE_BYTES } from './logo-capture.js';

function mapWith(...logoSlots: LogoSlot[]): TokenMap {
  return { version: 1, pinned: false, roles: {}, logoSlots };
}
const imgSlot: LogoSlot = { kind: 'header', selector: '#logo', technique: 'img', width: 120, height: 30 };

function fetchReturning(body: BlobPart, type: string, ok = true): typeof fetch {
  return vi.fn(async (): Promise<Response> => new Response(new Blob([body], { type }), { status: ok ? 200 : 404 }));
}

afterEach((): void => {
  document.body.replaceChildren();
});

describe('isImageSrc', () => {
  it('accepts http(s) and image data URLs only', () => {
    expect(isImageSrc('https://a.test/logo.png')).toBe(true);
    expect(isImageSrc('data:image/svg+xml,%3Csvg%2F%3E')).toBe(true);
    expect(isImageSrc('data:text/html,hi')).toBe(false);
    expect(isImageSrc('javascript:alert(1)')).toBe(false);
    expect(isImageSrc('blob:https://a.test/x')).toBe(false);
    expect(isImageSrc(null)).toBe(false);
  });
});

describe('captureHeaderLogo', () => {
  it('inlines a readable image as a data URL', async () => {
    document.body.innerHTML = '<img id="logo" src="https://app.test/logo.png">';
    const src = await captureHeaderLogo(document, mapWith(imgSlot), fetchReturning('PNG', 'image/png'));
    expect(src).toBe(`data:image/png;base64,${btoa('PNG')}`);
  });

  it('falls back to the URL when the page cannot read the bytes', async () => {
    document.body.innerHTML = '<img id="logo" src="https://cdn.test/logo.png">';
    const blocked = vi.fn(async (): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    });
    expect(await captureHeaderLogo(document, mapWith(imgSlot), blocked)).toBe('https://cdn.test/logo.png');
    expect(await captureHeaderLogo(document, mapWith(imgSlot), fetchReturning('<html>', 'text/html'))).toBe(
      'https://cdn.test/logo.png',
    );
    const huge = fetchReturning(new Uint8Array(MAX_CAPTURE_BYTES + 1), 'image/png');
    expect(await captureHeaderLogo(document, mapWith(imgSlot), huge)).toBe('https://cdn.test/logo.png');
  });

  it('serialises an inline SVG logo', async () => {
    document.body.innerHTML = '<header><svg id="logo" viewBox="0 0 10 10"><rect width="10" height="10"/></svg></header>';
    const slot: LogoSlot = { ...imgSlot, technique: 'inline-svg' };
    const src = await captureHeaderLogo(document, mapWith(slot), fetchReturning('', 'image/png'));
    expect(src?.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(src ?? '')).toContain('<rect');
  });

  it('uses the first header slot and ignores non-header ones', async () => {
    document.body.innerHTML = '<img id="a" src="https://x.test/a.png"><img id="b" src="https://x.test/b.png">';
    const other: LogoSlot = { ...imgSlot, kind: 'other', selector: '#a' };
    const header: LogoSlot = { ...imgSlot, selector: '#b' };
    const failing = fetchReturning('', 'image/png', false);
    expect(await captureHeaderLogo(document, mapWith(other, header), failing)).toBe('https://x.test/b.png');
  });

  it('returns null without a usable header logo', async () => {
    document.body.innerHTML = '<img id="logo" src="javascript:alert(1)">';
    expect(await captureHeaderLogo(document, mapWith(), fetch)).toBeNull();
    expect(await captureHeaderLogo(document, mapWith({ ...imgSlot, selector: '#missing' }), fetch)).toBeNull();
    expect(await captureHeaderLogo(document, mapWith(imgSlot), fetch)).toBeNull();
  });
});
