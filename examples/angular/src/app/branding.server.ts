import { CSP_NONCE, DOCUMENT, inject, Injectable } from '@angular/core';
import type { ThemeSpec } from '@right-label/core';
import { renderThemeCss, SERVER_STYLE_ATTRIBUTE } from '@right-label/server';
import { Branding } from './branding';
import { tokenMap } from './tenants';

/**
 * Flash-free first paint: writes the tenant's theme into <head> of the
 * server-rendered (here: prerendered) page, so the first frame is already
 * theirs. In the browser, BrowserBranding's runtime adopts this
 * <style data-right-label-ssr> and removes it in the same task.
 */
@Injectable()
export class ServerBranding extends Branding {
  readonly #document = inject(DOCUMENT);
  readonly #nonce = inject(CSP_NONCE, { optional: true });

  show(spec: ThemeSpec | null): void {
    const css = spec ? renderThemeCss(spec, tokenMap) : '';
    if (!css) return;
    const style = this.#document.createElement('style');
    style.setAttribute(SERVER_STYLE_ATTRIBUTE, '');
    if (this.#nonce) style.setAttribute('nonce', this.#nonce);
    style.textContent = css;
    this.#document.head.appendChild(style); // the server DOM has no append()
  }
}
