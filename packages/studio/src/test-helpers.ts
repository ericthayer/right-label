/** Test-only helpers for driving `<right-label-studio>` in happy-dom. */
import type { ThemeSpec, TokenMap } from '@right-label/core';
import { defineStudioElement, RightLabelStudioElement } from './element.js';

export const TOKEN_MAP: TokenMap = {
  version: 1,
  pinned: false,
  coverage: 0.86,
  roles: {
    primary: {
      source: '#2563eb',
      variables: [{ name: '--primary', scope: ':root', value: '#2563eb' }],
      literals: [],
      foreground: '#ffffff',
      foregroundVariables: [{ name: '--primary-foreground', scope: ':root', value: '#ffffff' }],
    },
    accent: { source: '#7c3aed', variables: [], literals: ['#6d28d9', '#5b21b6'], foreground: '#ffffff' },
    surface: { source: '#ffffff', variables: [{ name: '--background', scope: ':root', value: '#ffffff' }], literals: [] },
    text: { source: '#0f172a', variables: [{ name: '--foreground', scope: ':root', value: '#0f172a' }], literals: [] },
  },
  logoSlots: [{ kind: 'header', selector: '.logo', technique: 'img', width: 132.4, height: 28 }],
};

export const SPEC: ThemeSpec = { version: 1, name: 'Brand', colors: { primary: '#1f3a5f' }, logos: {} };

export function mount(): RightLabelStudioElement {
  defineStudioElement();
  const studio = document.createElement('right-label-studio');
  document.body.append(studio);
  return studio;
}

export function q<T extends Element = HTMLElement>(studio: RightLabelStudioElement, selector: string): T {
  const found = studio.shadowRoot?.querySelector<T>(selector);
  if (found === null || found === undefined) throw new Error(`no ${selector}`);
  return found;
}

export function row(studio: RightLabelStudioElement, role: string): {
  readonly hex: HTMLInputElement;
  readonly pick: HTMLInputElement;
  readonly clear: HTMLButtonElement;
  readonly detect: HTMLElement;
  readonly error: HTMLElement;
  readonly current: HTMLElement;
} {
  const base = `[data-role="${role}"]`;
  return {
    hex: q<HTMLInputElement>(studio, `${base} .hex`),
    pick: q<HTMLInputElement>(studio, `${base} .pick`),
    clear: q<HTMLButtonElement>(studio, `${base} .clear`),
    detect: q(studio, `${base} .detect`),
    error: q(studio, `${base} .row-error`),
    current: q(studio, `${base} .cur`),
  };
}

/** Records every studio event's detail. */
export function record(studio: RightLabelStudioElement): { type: string; detail: unknown }[] {
  const seen: { type: string; detail: unknown }[] = [];
  for (const type of ['theme-change', 'theme-save', 'theme-export', 'logo-capture']) {
    studio.addEventListener(type, (event: Event): void => {
      seen.push({ type, detail: event instanceof CustomEvent ? event.detail : undefined });
    });
  }
  return seen;
}

export function frame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame((): void => {
      resolve();
    });
  });
}

export function typeHex(input: HTMLInputElement, value: string, key = 'Enter'): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}
