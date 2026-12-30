/**
 * The "Build your own theme" panel: the real `<right-label-studio>`, loaded only
 * when the panel is first opened (it is not needed to view the demo).
 */
import type { ThemeSpec, TokenMap } from '@right-label/core';
import type { RightLabelStudioElement } from '@right-label/studio';
import { hasModelContext } from './webmcp-support.js';

export interface StudioPanelOptions {
  readonly slot: HTMLElement;
  readonly tokenMap: TokenMap;
  /** The theme to start from: the customer currently shown, if any. */
  readonly initial: () => ThemeSpec;
  readonly currentLogoSrc: string;
  readonly onChange: (spec: ThemeSpec) => void;
}

function specOf(event: Event): ThemeSpec | null {
  if (!(event instanceof CustomEvent)) return null;
  const detail: unknown = event.detail;
  if (typeof detail !== 'object' || detail === null || !('spec' in detail)) return null;
  return detail.spec as ThemeSpec;
}

export async function mountStudio(options: StudioPanelOptions): Promise<void> {
  const { defineStudioElement } = await import('@right-label/studio');
  defineStudioElement();
  const studio = document.createElement('right-label-studio') as RightLabelStudioElement;
  studio.variant = 'embedded';
  studio.origin = 'app.acme-crm.example';
  studio.tokenMap = options.tokenMap;
  studio.spec = options.initial();
  studio.currentLogoSrc = options.currentLogoSrc;
  studio.addEventListener('theme-change', (event) => {
    const spec = specOf(event);
    if (spec) options.onChange(spec);
  });
  studio.addEventListener('theme-save', () => {
    studio.status = 'Saved for this demo only. Nothing leaves your browser.';
  });
  options.slot.append(studio);
  // Agents edit the theme through the same editor the visitor sees.
  if (hasModelContext()) {
    const { registerStudioTools } = await import('@right-label/studio/webmcp');
    await registerStudioTools(studio);
  }
}
