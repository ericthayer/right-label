import { compileTheme, emptyThemeSpec, isThemeSpec, type ThemeSpec, type TokenMap } from '@right-label/core';
import { ColorRows } from './colors.js';
import type { StudioEventMap } from './events.js';
import { LogoSection } from './logo.js';
import { noticeCopy, nothingToThemeCopy } from './notice.js';
import { cloneSpec, coveragePercent } from './state.js';
import { studioStyleSheet } from './styles.js';
import { buildStudio, type StudioRefs } from './template.js';

export type StudioVariant = 'panel' | 'embedded';

const COMPILE_DELAY_MS = 120;
const UPGRADED_PROPERTIES = ['spec', 'tokenMap', 'origin', 'variant', 'canCapture', 'currentLogoSrc', 'status'] as const;

/**
 * `<right-label-studio>`: the theme editor. Renders in shadow DOM so the
 * host theme it is editing cannot restyle the editor itself; the `--rl-*`
 * custom properties are its only theming surface.
 *
 * Hosts set `spec` and `tokenMap`, then listen for the events in
 * `StudioEventMap`. Attributes: `variant="panel|embedded"`, `theme="light"`,
 * `origin`.
 */
export class RightLabelStudioElement extends HTMLElement {
  static readonly tagName = 'right-label-studio';
  static readonly observedAttributes = ['origin', 'variant'];

  #spec: ThemeSpec = emptyThemeSpec();
  /** The spec the host last set; Reset returns to it. */
  #baseline: ThemeSpec = emptyThemeSpec();
  #tokenMap: TokenMap | null = null;
  #currentLogoSrc: string | null = null;
  #canCapture = false;
  #changeQueued = false;
  #compileTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the notices last showed, so unchanged copy is not re-announced on every edit. */
  #noticeKey = '';
  #footerObserver: ResizeObserver | null = null;

  readonly #root: ShadowRoot;
  readonly #refs: StudioRefs;
  readonly #colors: ColorRows;
  readonly #logo: LogoSection;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
    this.#root.adoptedStyleSheets = [studioStyleSheet()];
    this.#refs = buildStudio(this.#root);
    // The getter below reads private state, so it needs the element itself.
    const studio = this;
    const editor = {
      get spec(): ThemeSpec {
        return studio.#spec;
      },
      edit: (next: ThemeSpec): void => {
        this.#edit(next);
      },
      requestCapture: (): void => {
        this.#emit('logo-capture', null);
      },
    };
    this.#colors = new ColorRows(this.#refs.rows, editor);
    this.#logo = new LogoSection(this.#refs, editor);
    this.#wireFooter();
    this.#applyVariant();
    this.#render(true);
  }

  connectedCallback(): void {
    this.#observeFooter();
    // Properties set before the element was defined live on the instance; re-route them.
    for (const name of UPGRADED_PROPERTIES) {
      if (!Object.hasOwn(this, name)) continue;
      const value: unknown = Reflect.get(this, name);
      Reflect.deleteProperty(this, name);
      Reflect.set(this, name, value);
    }
  }

  disconnectedCallback(): void {
    clearTimeout(this.#compileTimer);
    this.#footerObserver?.disconnect();
    this.#footerObserver = null;
  }

  /**
   * The panel footer is sticky; its height feeds `scroll-margin-bottom` on the
   * controls above it so a control focused by Tab is never hidden behind it
   * (WCAG 2.4.11).
   */
  #observeFooter(): void {
    if (this.#footerObserver !== null || typeof ResizeObserver !== 'function') return;
    const { footer } = this.#refs;
    this.#footerObserver = new ResizeObserver((): void => {
      footer.parentElement?.style.setProperty('--_footer-space', `${String(Math.ceil(footer.offsetHeight))}px`);
    });
    this.#footerObserver.observe(footer);
  }

  attributeChangedCallback(name: string): void {
    if (name === 'variant') this.#applyVariant();
    else this.#renderHeader();
  }

  /** The theme being edited. Setting it does not fire `theme-change`, and it becomes the Reset point. */
  get spec(): ThemeSpec {
    return this.#spec;
  }
  set spec(value: ThemeSpec) {
    const next = isThemeSpec(value) ? cloneSpec(value) : emptyThemeSpec();
    this.#spec = next;
    this.#baseline = cloneSpec(next);
    this.#logo.clearError();
    this.#render(true);
    this.#scheduleCompile();
  }

  /** What was detected on the host: current colours, logo slots, coverage. */
  get tokenMap(): TokenMap | null {
    return this.#tokenMap;
  }
  set tokenMap(value: TokenMap | null) {
    this.#tokenMap = value;
    this.#render(false);
    this.#scheduleCompile();
  }

  /** The app being themed, shown in the panel header. Reflects `origin`. */
  get origin(): string {
    return this.getAttribute('origin') ?? '';
  }
  set origin(value: string) {
    if (value) this.setAttribute('origin', value);
    else this.removeAttribute('origin');
  }

  get variant(): StudioVariant {
    return this.getAttribute('variant') === 'embedded' ? 'embedded' : 'panel';
  }
  set variant(value: StudioVariant) {
    this.setAttribute('variant', value);
  }

  /** Shows "Capture from site", which fires `logo-capture`. */
  get canCapture(): boolean {
    return this.#canCapture;
  }
  set canCapture(value: boolean) {
    this.#canCapture = value;
    this.#render(false);
  }

  /** The host's own logo, for the "Current" tile. http(s), blob or image data URL. */
  get currentLogoSrc(): string | null {
    return this.#currentLogoSrc;
  }
  set currentLogoSrc(value: string | null) {
    this.#currentLogoSrc = typeof value === 'string' && value !== '' ? value : null;
    this.#render(false);
  }

  /** Host status text, announced politely. */
  get status(): string {
    return this.#refs.status.textContent;
  }
  set status(value: string) {
    this.#refs.status.textContent = value;
  }

  /**
   * Edits the theme as the user would: fires `theme-change` and keeps the
   * Reset point. For tools acting for the user (WebMCP); hosts loading a
   * stored theme set `spec` instead.
   */
  applyEdit(spec: ThemeSpec): void {
    if (!isThemeSpec(spec)) return;
    this.#edit(cloneSpec(spec));
    this.#render(true);
  }

  /** Returns to the spec the host last set, as the Reset button does. */
  reset(): void {
    this.#logo.clearError();
    this.#edit(cloneSpec(this.#baseline));
    this.#render(true);
  }

  /** Shows an error under the logo section (e.g. a failed capture). Empty clears it. */
  showLogoError(message: string): void {
    if (message === '') this.#logo.clearError();
    else this.#logo.showError(message);
  }

  #emit<K extends keyof StudioEventMap>(type: K, detail: StudioEventMap[K]['detail']): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #edit(next: ThemeSpec): void {
    this.#spec = next;
    this.#render(false);
    this.#queueChange();
    this.#scheduleCompile();
  }

  /** One `theme-change` per animation frame, carrying the latest spec. */
  #queueChange(): void {
    if (this.#changeQueued) return;
    this.#changeQueued = true;
    requestAnimationFrame((): void => {
      this.#changeQueued = false;
      this.#emit('theme-change', { spec: this.#spec });
    });
  }

  #wireFooter(): void {
    const { reset, save, slot, hostActions } = this.#refs;
    reset.addEventListener('click', (): void => {
      this.reset();
    });
    this.#refs.export.addEventListener('click', (): void => {
      this.#emit('theme-export', { spec: this.#spec });
    });
    save.addEventListener('click', (): void => {
      this.#emit('theme-save', { spec: this.#spec });
    });
    slot.addEventListener('slotchange', (): void => {
      hostActions.hidden = slot.assignedNodes({ flatten: true }).length === 0;
    });
  }

  #applyVariant(): void {
    const embedded = this.variant === 'embedded';
    const refs = this.#refs;
    const level = embedded ? '3' : '2';
    refs.logoHeading.setAttribute('aria-level', level);
    refs.colorsHeading.setAttribute('aria-level', level);
    refs.replace.textContent = embedded ? 'Replace' : 'Replace file';
    refs.reset.textContent = embedded ? 'Reset to default' : 'Reset';
    refs.export.hidden = embedded;
    // Keep DOM order equal to visual order, so the tab order follows the layout.
    if (embedded) {
      refs.logoCard.append(refs.logoActions);
      refs.buttons.prepend(refs.save);
    } else {
      refs.logoCard.after(refs.logoActions);
      refs.buttons.append(refs.save);
    }
  }

  #renderHeader(): void {
    const { origin, originText } = this.#refs;
    originText.textContent = this.origin;
    origin.hidden = this.origin === '';
  }

  #render(force: boolean): void {
    const refs = this.#refs;
    this.#renderHeader();
    const percent = coveragePercent(this.#tokenMap);
    refs.coverage.hidden = percent === null;
    if (percent !== null) {
      refs.coverageValue.textContent = `${String(percent)}%`;
      refs.meter.setAttribute('aria-valuenow', String(percent));
      refs.meter.setAttribute('aria-valuetext', `${String(percent)} percent of colored surface is themeable`);
      refs.meterFill.style.width = `${String(percent)}%`;
    }
    this.#logo.render({
      spec: this.#spec,
      tokenMap: this.#tokenMap,
      currentLogoSrc: this.#currentLogoSrc,
      canCapture: this.#canCapture,
    });
    this.#colors.render(this.#spec, this.#tokenMap, this.#root.activeElement, force);
  }

  #scheduleCompile(): void {
    clearTimeout(this.#compileTimer);
    if (this.#tokenMap === null) {
      this.#renderNotices([], [], null);
      return;
    }
    this.#compileTimer = setTimeout((): void => {
      this.#compileTimer = undefined;
      const tokenMap = this.#tokenMap;
      if (tokenMap === null) return;
      try {
        const copy = noticeCopy(compileTheme(this.#spec, tokenMap).warnings, tokenMap);
        this.#renderNotices(copy.fixed, copy.unfixed, copy.empty);
      } catch {
        this.#renderNotices([], [], nothingToThemeCopy(tokenMap));
      }
    }, COMPILE_DELAY_MS);
  }

  #renderNotices(fixed: readonly string[], unfixed: readonly string[], empty: string | null): void {
    // The notices are a live region: only touch them when the copy changes.
    const key = JSON.stringify([fixed, unfixed, empty]);
    if (key === this.#noticeKey) return;
    this.#noticeKey = key;
    const refs = this.#refs;
    const lines = (texts: readonly string[]): HTMLSpanElement[] =>
      texts.map((text) => {
        const span = this.ownerDocument.createElement('span');
        span.textContent = text;
        return span;
      });
    refs.fixedText.replaceChildren(...lines(fixed));
    refs.warnText.replaceChildren(...lines(unfixed));
    refs.emptyText.textContent = empty ?? '';
    refs.fixedNotice.hidden = fixed.length === 0;
    refs.warnNotice.hidden = unfixed.length === 0;
    refs.emptyNotice.hidden = empty === null;
    refs.notices.classList.toggle('has-items', fixed.length + unfixed.length > 0 || empty !== null);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'right-label-studio': RightLabelStudioElement;
  }
}

export function defineStudioElement(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(RightLabelStudioElement.tagName)) {
    registry.define(RightLabelStudioElement.tagName, RightLabelStudioElement);
  }
}
