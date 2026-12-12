import { ApplicationRef, inject, Injectable } from '@angular/core';
import type { ThemeSpec } from '@right-label/core';
import type { ThemeHandle } from '@right-label/runtime';
import { tokenMap } from './tenants';

/**
 * Shows a tenant's theme, or the vendor's own brand for `null`.
 * app.config.ts provides BrowserBranding (below); app.config.server.ts
 * overrides it with ServerBranding, which writes the theme into the
 * prerendered HTML instead.
 */
export abstract class Branding {
  abstract show(spec: ThemeSpec | null): void;
}

/**
 * Applies the theme once, then updates it in place as the user moves between
 * workspaces, and removes it for a workspace without one. Calls are chained,
 * and the first waits until hydration is done, so the runtime never touches
 * the DOM while Angular is still claiming it.
 */
@Injectable()
export class BrowserBranding extends Branding {
  #handle: Promise<ThemeHandle | null> = inject(ApplicationRef)
    .whenStable()
    .then(() => null);

  show(spec: ThemeSpec | null): void {
    this.#handle = this.#handle
      .then(async (current) => {
        if (!spec) {
          current?.remove();
          return null;
        }
        if (current) {
          current.update(spec);
          return current;
        }
        // Imported here, not at the top: the runtime is browser-only (its
        // module extends HTMLElement) and this file is also part of the
        // server bundle.
        const { applyTheme } = await import('@right-label/runtime');
        return applyTheme(spec, { tokenMap });
      })
      .catch((error: unknown) => {
        console.error('Right Label:', error);
        return null;
      });
  }
}
