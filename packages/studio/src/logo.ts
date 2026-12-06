/** The logo section: current → yours tiles, replace from file, capture from site. */
import type { ThemeSpec, TokenMap } from '@right-label/core';
import type { EditorHost } from './colors.js';
import { readLogoFile } from './logo-file.js';
import { headerSlotSize, isImageUrl, withLogo } from './state.js';
import type { StudioRefs } from './template.js';

export interface LogoHost extends EditorHost {
  requestCapture(): void;
}

export interface LogoView {
  readonly spec: ThemeSpec;
  readonly tokenMap: TokenMap | null;
  readonly currentLogoSrc: string | null;
  readonly canCapture: boolean;
}

function showImage(img: HTMLImageElement, placeholder: HTMLElement, src: string | null, alt: string): void {
  const usable = src !== null && isImageUrl(src);
  if (usable && img.getAttribute('src') !== src) img.src = src;
  if (!usable) img.removeAttribute('src');
  img.alt = alt;
  img.hidden = !usable;
  placeholder.hidden = usable;
}

export class LogoSection {
  readonly #refs: StudioRefs;
  readonly #host: LogoHost;

  constructor(refs: StudioRefs, host: LogoHost) {
    this.#refs = refs;
    this.#host = host;
    refs.replace.addEventListener('click', (): void => {
      refs.file.click();
    });
    refs.file.addEventListener('change', (): void => {
      void this.#readPicked();
    });
    refs.capture.addEventListener('click', (): void => {
      this.clearError();
      host.requestCapture();
    });
    for (const [img, placeholder] of [
      [refs.currentImg, refs.currentPh],
      [refs.yoursImg, refs.yoursPh],
    ] as const) {
      img.addEventListener('error', (): void => {
        if (!img.hasAttribute('src')) return;
        img.hidden = true;
        placeholder.hidden = false;
      });
    }
  }

  async #readPicked(): Promise<void> {
    const file = this.#refs.file.files?.[0];
    this.#refs.file.value = '';
    if (file === undefined) return;
    const result = await readLogoFile(file);
    if (!result.ok) {
      this.showError(result.message);
      return;
    }
    this.clearError();
    this.#host.edit(withLogo(this.#host.spec, { src: result.src }));
  }

  showError(message: string): void {
    this.#refs.logoError.textContent = message;
  }

  clearError(): void {
    this.#refs.logoError.textContent = '';
  }

  render(view: LogoView): void {
    const refs = this.#refs;
    showImage(refs.currentImg, refs.currentPh, view.currentLogoSrc, 'Current logo');
    const asset = view.spec.logos.header;
    const alt = asset?.alt !== undefined && asset.alt !== '' ? asset.alt : 'Your logo';
    showImage(refs.yoursImg, refs.yoursPh, asset?.src ?? null, alt);
    refs.capture.hidden = !view.canCapture;
    const size = headerSlotSize(view.tokenMap);
    refs.logoHelp.textContent =
      size === null
        ? 'Favicon follows the same file.'
        : `Fits the header slot at ${String(size.width)} × ${String(size.height)} px. Favicon follows the same file.`;
  }
}
