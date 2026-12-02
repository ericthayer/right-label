import { SCHEMA_VERSION, isThemeSpec, type ThemeSpec, type TokenMap } from '@right-label/core';
import { applyTheme, type ThemeHandle } from './apply.js';

function isTokenMap(value: unknown): value is TokenMap {
  if (typeof value !== 'object' || value === null) return false;
  const map = value as Partial<Record<keyof TokenMap, unknown>>;
  return (
    map.version === SCHEMA_VERSION &&
    typeof map.roles === 'object' &&
    map.roles !== null &&
    Array.isArray(map.logoSlots)
  );
}

async function fetchJson(url: string, base: string): Promise<unknown> {
  const response = await fetch(new URL(url, base).href);
  if (!response.ok) throw new Error(`right-label: ${url} responded ${response.status}`);
  return response.json();
}

/**
 * `<right-label-theme src="/api/tenant/theme.json">` — declarative wrapper
 * around `applyTheme` for hosts that prefer markup over a script call.
 *
 * `token-map` optionally names a pinned TokenMap JSON; without it the token
 * map is detected. Dispatches `theme-applied` (detail: contrast warnings) and
 * `theme-error` (detail: the error). Renders nothing.
 */
export class RightLabelThemeElement extends HTMLElement {
  static readonly tagName = 'right-label-theme';
  static readonly observedAttributes: readonly string[] = ['src', 'token-map'];

  #handle: ThemeHandle | null = null;
  /** `token-map` value the current handle was created with. */
  #mapUrl: string | null = null;
  /** Bumped on every (re)load and disconnect; stale async results are dropped. */
  #run = 0;

  connectedCallback(): void {
    this.hidden = true;
    void this.#load();
  }

  disconnectedCallback(): void {
    this.#run++;
    this.#clear();
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (this.isConnected && before !== after) void this.#load();
  }

  #clear(): void {
    this.#handle?.remove();
    this.#handle = null;
  }

  async #load(): Promise<void> {
    const run = ++this.#run;
    const stale = (): boolean => run !== this.#run;
    try {
      const src = this.getAttribute('src');
      const mapUrl = this.getAttribute('token-map');
      if (!src) return this.#clear();
      const base = this.ownerDocument.baseURI;
      const [spec, map] = await Promise.all([fetchJson(src, base), mapUrl ? fetchJson(mapUrl, base) : undefined]);
      if (stale()) return;
      if (!isThemeSpec(spec)) throw new Error(`right-label: ${src} is not a theme`);
      if (map !== undefined && !isTokenMap(map)) throw new Error(`right-label: ${mapUrl} is not a token map`);

      if (this.#handle && mapUrl === this.#mapUrl) {
        // Same host mapping: swap the spec in place, no re-detection, no flash.
        this.#handle.update(spec);
      } else {
        this.#clear();
        const handle = await this.#apply(spec, map);
        if (stale()) return handle.remove();
        this.#handle = handle;
        this.#mapUrl = mapUrl;
      }
      this.dispatchEvent(new CustomEvent('theme-applied', { detail: this.#handle?.warnings ?? [] }));
    } catch (error) {
      if (!stale()) this.dispatchEvent(new CustomEvent('theme-error', { detail: error }));
    }
  }

  #apply(spec: ThemeSpec, tokenMap: TokenMap | undefined): Promise<ThemeHandle> {
    const root = this.ownerDocument;
    return applyTheme(spec, tokenMap ? { tokenMap, root } : { root });
  }
}

export function defineThemeElement(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(RightLabelThemeElement.tagName)) {
    registry.define(RightLabelThemeElement.tagName, RightLabelThemeElement);
  }
}
