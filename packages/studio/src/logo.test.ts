import { afterEach, describe, expect, it } from 'vitest';
import { MAX_LOGO_BYTES, readLogoFile } from './logo-file.js';
import { frame, mount, q, record, SPEC } from './test-helpers.js';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

async function pick(input: HTMLInputElement, file: File): Promise<void> {
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change'));
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach((): void => {
  document.body.replaceChildren();
});

describe('readLogoFile', () => {
  it('reads an allowed image as a data URL of its type', async () => {
    const result = await readLogoFile(new File([PNG], 'logo.png', { type: 'image/png' }));
    expect(result.ok && result.src.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('falls back to the extension when the browser gives no type', async () => {
    const result = await readLogoFile(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg'));
    expect(result.ok && result.src.startsWith('data:image/svg+xml')).toBe(true);
  });

  it('rejects other types and files over 512 KB', async () => {
    expect(await readLogoFile(new File(['x'], 'a.html', { type: 'text/html' }))).toEqual({
      ok: false,
      message: 'Use a PNG, JPEG, GIF, WebP or SVG image.',
    });
    const big = await readLogoFile(new File([new Uint8Array(MAX_LOGO_BYTES + 1)], 'big.png', { type: 'image/png' }));
    expect(big).toEqual({ ok: false, message: 'That file is 513 KB. Logos can be up to 512 KB.' });
  });
});

describe('logo section', () => {
  it('Replace file opens the picker; a picked file sets header and favicon', async () => {
    const studio = mount();
    studio.spec = SPEC;
    const events = record(studio);
    const input = q<HTMLInputElement>(studio, 'input[type="file"]');
    let opened = 0;
    input.addEventListener('click', (event) => {
      opened++;
      event.preventDefault();
    });
    q<HTMLButtonElement>(studio, '[data-ref="replace"]').click();
    expect(opened).toBe(1);
    expect(input.accept).toContain('image/svg+xml');

    await pick(input, new File([PNG], 'logo.png', { type: 'image/png' }));
    await frame();
    const change = events.find((event) => event.type === 'theme-change')?.detail as
      | { spec: typeof SPEC }
      | undefined;
    const header = change?.spec.logos.header?.src ?? '';
    expect(header.startsWith('data:image/png')).toBe(true);
    expect(change?.spec.logos.favicon?.src).toBe(header);
    expect(q<HTMLImageElement>(studio, '[data-ref="yoursImg"]').hidden).toBe(false);
    expect(q<HTMLImageElement>(studio, '[data-ref="yoursImg"]').getAttribute('src')).toBe(header);
  });

  it('shows a visible error for a file that is too large', async () => {
    const studio = mount();
    const events = record(studio);
    const input = q<HTMLInputElement>(studio, 'input[type="file"]');
    await pick(input, new File([new Uint8Array(MAX_LOGO_BYTES + 1024)], 'huge.png', { type: 'image/png' }));
    const error = q(studio, '[data-ref="logoError"]');
    expect(error.textContent).toBe('That file is 513 KB. Logos can be up to 512 KB.');
    expect(error.getAttribute('role')).toBe('alert');
    expect(events).toEqual([]);
  });

  it('shows the host logo when set, and a placeholder otherwise', () => {
    const studio = mount();
    const img = q<HTMLImageElement>(studio, '[data-ref="currentImg"]');
    expect(img.hidden).toBe(true);
    studio.currentLogoSrc = 'https://example.com/logo.png';
    expect(img.hidden).toBe(false);
    expect(img.getAttribute('src')).toBe('https://example.com/logo.png');
    studio.currentLogoSrc = 'javascript:alert(1)';
    expect(img.hidden).toBe(true);
    expect(img.hasAttribute('src')).toBe(false);
  });
});
