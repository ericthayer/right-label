import { emptyThemeSpec, sanitizeLogoSrc, type ThemeSpec, type TokenMap } from '@right-label/core';
import { ensureContentScript, sendToTab } from './client.js';
import { downloadTheme } from './export.js';
import { isImageSrc } from './logo-capture.js';
import { hostOf, RESTRICTED_TEXT, specFromEvent, UNKNOWN_TEXT } from './panel-text.js';
import { isEnabled, loadTheme, saveTheme, setEnabled } from './storage.js';
import {
  classifyUrl,
  getActiveTab,
  hasOriginPermission,
  requestOriginPermission,
  type TabTarget,
} from './tabs.js';

/** The part of `<right-label-studio>` the controller relies on. */
export interface StudioLike extends EventTarget {
  spec: ThemeSpec;
  tokenMap: TokenMap | null;
  /** Rendered in the studio's polite live region. */
  status: string;
  /** Shown as the chip in the studio header. */
  origin: string;
  canCapture: boolean;
  currentLogoSrc: string | null;
}

export interface PanelElements {
  readonly studio: StudioLike;
  /** Slotted into the studio's `actions` slot. */
  readonly enableButton: HTMLButtonElement;
  readonly autoApply: HTMLInputElement;
}

export interface PanelOptions {
  /** Coalesces live-preview applies; defaults to `requestAnimationFrame`. */
  readonly schedule?: (run: () => void) => void;
}

/**
 * Drives the side panel: tracks the active tab, resolves access, injects the
 * content script, feeds the studio, and relays edits back to the page.
 */
export class PanelController {
  readonly #el: PanelElements;
  readonly #schedule: (run: () => void) => void;
  #seq = 0;
  #tabId: number | null = null;
  #target: TabTarget = { kind: 'unknown' };
  /** Origin whose spec is loaded into the studio; edits survive reloads on it. */
  #specOrigin: string | null = null;
  /** True once the user edited the spec for the current origin. */
  #previewing = false;
  /** True when the content script is live in the current tab. */
  #connected = false;
  #pendingSpec: ThemeSpec | null = null;
  #applyScheduled = false;

  constructor(elements: PanelElements, options: PanelOptions = {}) {
    this.#el = elements;
    this.#schedule =
      options.schedule ??
      ((run: () => void): void => {
        requestAnimationFrame(run);
      });
  }

  /** Wires DOM and browser events, then syncs with the active tab. */
  async start(): Promise<void> {
    const { studio, enableButton, autoApply } = this.#el;
    studio.canCapture = true;
    studio.addEventListener('theme-change', (event: Event): void => {
      const spec = specFromEvent(event);
      if (spec !== null) this.#queueApply(spec);
    });
    studio.addEventListener('theme-save', (event: Event): void => {
      const spec = specFromEvent(event);
      if (spec !== null) void this.#save(spec);
    });
    enableButton.addEventListener('click', (): void => {
      void this.#enableOnSite();
    });
    studio.addEventListener('theme-export', (event: Event): void => {
      downloadTheme(specFromEvent(event) ?? studio.spec);
    });
    studio.addEventListener('logo-capture', (): void => {
      void this.#captureLogo();
    });
    autoApply.addEventListener('change', (): void => {
      void this.#toggleAutoApply(autoApply.checked);
    });

    const resync = (): void => {
      void this.refresh();
    };
    chrome.tabs.onActivated.addListener(resync);
    chrome.tabs.onUpdated.addListener((tabId, changeInfo): void => {
      if (tabId === this.#tabId && changeInfo.status === 'complete') resync();
    });
    chrome.permissions.onAdded.addListener(resync);
    chrome.permissions.onRemoved.addListener(resync);

    await this.refresh();
  }

  /** Re-resolves the active tab. Safe to call repeatedly; the latest call wins. */
  async refresh(): Promise<void> {
    const seq = ++this.#seq;
    const stale = (): boolean => seq !== this.#seq;
    const { studio } = this.#el;

    const tab = await getActiveTab();
    if (stale()) return;
    const target = classifyUrl(tab?.url);
    this.#tabId = tab?.id ?? null;
    this.#target = target;
    this.#connected = false;
    studio.origin = target.kind === 'site' ? hostOf(target.origin) : '';

    if (tab?.id === undefined || target.kind !== 'site') {
      studio.tokenMap = null;
      studio.currentLogoSrc = null;
      this.#render(target.kind === 'restricted' ? RESTRICTED_TEXT[target.reason] : UNKNOWN_TEXT, false);
      return;
    }
    const tabId = tab.id;

    const persistent = await hasOriginPermission(target.pattern);
    const injected = await ensureContentScript(tabId);
    if (stale()) return;
    if (!injected.ok) {
      studio.tokenMap = null;
      studio.currentLogoSrc = null;
      this.#render(
        persistent
          ? `Could not reach this page: ${injected.message}`
          : `Right Label needs your permission to work on ${target.origin}.`,
        !persistent,
      );
      return;
    }
    this.#connected = true;

    const saved = await loadTheme(target.origin);
    const enabled = await isEnabled(target.origin);
    if (stale()) return;
    if (this.#specOrigin !== target.origin) {
      this.#specOrigin = target.origin;
      this.#previewing = false;
      studio.spec = saved ?? emptyThemeSpec();
    }
    this.#el.autoApply.checked = enabled;

    const detected = await sendToTab(tabId, { type: 'detect' });
    if (stale()) return;
    studio.tokenMap = detected.type === 'detected' ? detected.tokenMap : null;

    // Read the host's logo before a theme is applied over it.
    const logo = detected.type === 'detected' ? await sendToTab(tabId, { type: 'capture-logo' }) : null;
    if (stale()) return;
    studio.currentLogoSrc = logo?.type === 'logo' && isImageSrc(logo.src) ? logo.src : null;

    // Restore what the user was looking at before the page (re)loaded.
    const toApply = this.#previewing ? studio.spec : enabled ? saved : null;
    const applied = toApply === null ? null : await sendToTab(tabId, { type: 'apply', spec: toApply });
    if (stale()) return;

    const problems: string[] = [];
    if (detected.type !== 'detected') {
      problems.push(`Could not read this page's colours: ${detected.type === 'error' ? detected.message : 'unexpected reply'}.`);
    }
    if (applied !== null && applied.type !== 'applied') {
      problems.push(`Could not apply the theme: ${applied.type === 'error' ? applied.message : 'unexpected reply'}.`);
    }
    const base = persistent
      ? `Ready on ${target.origin}.`
      : `Working on ${target.origin} for this visit. Enable on this site to keep access after you leave the page.`;
    this.#render(problems.length > 0 ? problems.join(' ') : base, !persistent);
  }

  #setStatus(text: string): void {
    this.#el.studio.status = text;
  }

  #render(text: string, showEnable: boolean): void {
    const { enableButton, autoApply } = this.#el;
    this.#setStatus(text);
    enableButton.hidden = !showEnable;
    autoApply.disabled = this.#target.kind !== 'site';
  }

  #queueApply(spec: ThemeSpec): void {
    this.#previewing = true;
    this.#pendingSpec = spec;
    if (this.#applyScheduled) return;
    this.#applyScheduled = true;
    this.#schedule((): void => {
      this.#applyScheduled = false;
      const latest = this.#pendingSpec;
      this.#pendingSpec = null;
      if (latest !== null) void this.#apply(latest);
    });
  }

  async #apply(spec: ThemeSpec): Promise<void> {
    const tabId = this.#tabId;
    if (tabId === null || !this.#connected) return;
    const seq = this.#seq;
    const reply = await sendToTab(tabId, { type: 'apply', spec });
    if (seq !== this.#seq) return;
    if (reply.type === 'applied') {
      const count = reply.warnings.length;
      this.#setStatus(
        count === 0 ? 'Theme applied.' : `Theme applied with ${String(count)} contrast warning${count === 1 ? '' : 's'}.`,
      );
    } else {
      this.#setStatus(`Could not apply the theme: ${reply.type === 'error' ? reply.message : 'unexpected reply'}.`);
    }
  }

  /** "Capture from site": puts the page's header logo into the spec, then previews it. */
  async #captureLogo(): Promise<void> {
    const tabId = this.#tabId;
    if (tabId === null || !this.#connected) {
      this.#setStatus('Open a website tab to capture its logo.');
      return;
    }
    const seq = this.#seq;
    const reply = await sendToTab(tabId, { type: 'capture-logo' });
    if (seq !== this.#seq) return;
    if (reply.type !== 'logo' || !isImageSrc(reply.src)) {
      this.#setStatus(reply.type === 'error' ? `Could not capture the logo: ${reply.message}.` : 'No logo found on this page.');
      return;
    }
    // The page's logo is untrusted: an inline SVG is sanitised, anything else checked, as for an upload.
    const safe = sanitizeLogoSrc(reply.src);
    if (!safe.ok) {
      this.#setStatus(`Could not use this page's logo. ${safe.problems[0] ?? ''}`);
      return;
    }
    const { studio } = this.#el;
    const { src } = safe;
    // The studio takes the new spec as given (no theme-change), so preview it here.
    const spec: ThemeSpec = { ...studio.spec, logos: { ...studio.spec.logos, header: { src }, favicon: { src } } };
    studio.spec = spec;
    this.#queueApply(spec);
    this.#setStatus('Logo captured from this page.');
  }

  async #save(spec: ThemeSpec): Promise<void> {
    const target = this.#target;
    if (target.kind !== 'site') {
      this.#setStatus('Nothing saved: open a website tab first.');
      return;
    }
    try {
      await saveTheme(target.origin, spec);
      await setEnabled(target.origin, true);
      this.#el.autoApply.checked = true;
      this.#setStatus(`Theme saved for ${target.origin}.`);
    } catch {
      this.#setStatus('Could not save the theme.');
    }
  }

  async #enableOnSite(): Promise<void> {
    const target = this.#target;
    if (target.kind !== 'site') return;
    // First statement that touches a promise: keeps the click's user gesture.
    const granted = await requestOriginPermission(target.pattern);
    if (granted) {
      await this.refresh();
    } else {
      this.#setStatus(`Permission for ${target.origin} was not granted.`);
    }
  }

  async #toggleAutoApply(enabled: boolean): Promise<void> {
    const target = this.#target;
    const tabId = this.#tabId;
    if (target.kind !== 'site') return;
    await setEnabled(target.origin, enabled);
    if (tabId === null || !this.#connected) return;
    if (!enabled) {
      this.#previewing = false;
      await sendToTab(tabId, { type: 'remove' });
      this.#setStatus(`Theme turned off on ${target.origin}.`);
      return;
    }
    const saved = await loadTheme(target.origin);
    if (saved === null) {
      this.#setStatus('Save a theme to keep it applied on this site.');
      return;
    }
    await this.#apply(saved);
  }
}
