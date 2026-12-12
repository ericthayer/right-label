/**
 * Accessibility regressions for `<right-label-studio>` (WCAG 2.2 AA, see
 * docs/accessibility.md): names, roles and live regions. The browser-level
 * checks (axe, focus, reflow, target size) live in scripts/a11y-audit.mjs.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RightLabelStudioElement } from './element.js';
import { STUDIO_CSS } from './styles.js';
import { mount, q, row, SPEC, TOKEN_MAP, typeHex } from './test-helpers.js';

afterEach((): void => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** A simplified accessible-name computation, enough for the studio's markup. */
function nameOf(el: Element): string {
  const root = el.getRootNode() as ShadowRoot;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy !== null) {
    return labelledBy
      .split(' ')
      .map((id) => root.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  }
  const label = el.getAttribute('aria-label');
  if (label !== null && label !== '') return label;
  if (el instanceof HTMLInputElement && el.id !== '') {
    const forLabel = root.querySelector(`label[for="${el.id}"]`);
    if (forLabel !== null) return forLabel.textContent.trim();
  }
  if (el instanceof HTMLButtonElement) return el.textContent.trim();
  return '';
}

function controls(studio: RightLabelStudioElement): Element[] {
  return [...(studio.shadowRoot?.querySelectorAll('button, input') ?? [])].filter(
    (el) => el.getAttribute('aria-hidden') !== 'true',
  );
}

describe('studio accessibility: names and roles', () => {
  for (const variant of ['panel', 'embedded'] as const) {
    it(`gives every exposed control a name (${variant})`, () => {
      const studio = mount();
      studio.variant = variant;
      studio.tokenMap = TOKEN_MAP;
      studio.spec = SPEC;
      studio.canCapture = true;
      const unnamed = controls(studio).filter((el) => nameOf(el) === '');
      expect(unnamed.map((el) => el.outerHTML)).toEqual([]);
    });
  }

  it('hides the native file input from assistive tech and the tab order', () => {
    const studio = mount();
    const file = q<HTMLInputElement>(studio, 'input[type="file"]');
    expect(file.getAttribute('aria-hidden')).toBe('true');
    expect(file.tabIndex).toBe(-1);
    const replace = q(studio, '[data-ref="replace"]');
    expect(replace.getAttribute('aria-describedby')).toBe('logo-help logo-error');
  });

  it('names the current (host) swatch with its value, and hides it when there is none', () => {
    const studio = mount();
    const current = row(studio, 'primary').current;
    expect(current.getAttribute('aria-hidden')).toBe('true');
    expect(current.hasAttribute('aria-label')).toBe(false);
    studio.tokenMap = TOKEN_MAP;
    expect(current.getAttribute('role')).toBe('img');
    expect(current.getAttribute('aria-label')).toBe('Current Primary: #2563EB');
    expect(current.hasAttribute('aria-hidden')).toBe(false);
    expect(row(studio, 'secondary').current.getAttribute('aria-hidden')).toBe('true');
  });

  it('says when a picker has no color instead of implying black', () => {
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    expect(row(studio, 'secondary').pick.getAttribute('aria-label')).toBe('Secondary color picker, no color set');
    studio.spec = { ...SPEC, colors: { secondary: '#336699' } };
    expect(row(studio, 'secondary').pick.getAttribute('aria-label')).toBe('Secondary color picker');
    expect(row(studio, 'secondary').pick.value).toBe('#336699');
  });

  it('describes each hex field by its detection and error text', () => {
    const studio = mount();
    const { hex, detect, error } = row(studio, 'accent');
    expect(hex.getAttribute('aria-describedby')).toBe(`${detect.id} ${error.id}`);
  });

  it('sets heading levels per variant', () => {
    const studio = mount();
    const levels = (): (string | null)[] =>
      [...(studio.shadowRoot?.querySelectorAll('[role="heading"]') ?? [])].map((h) => h.getAttribute('aria-level'));
    expect(levels()).toEqual(['2', '2']);
    studio.variant = 'embedded';
    expect(levels()).toEqual(['3', '3']);
    expect(q(studio, 'h2.title').textContent).toBe('Make it yours');
  });

  it('labels the coverage meter', () => {
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    const meter = q(studio, '[role="meter"]');
    expect(nameOf(meter)).toBe('Coverage on this app');
  });
});

describe('studio accessibility: live regions', () => {
  it('announces an invalid hex through an alert that is always in the tree', () => {
    const studio = mount();
    studio.spec = SPEC;
    const { hex, error } = row(studio, 'primary');
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('');
    typeHex(hex, 'nope');
    expect(error.textContent).toBe('Enter a color like #1F3A5F.');
    typeHex(hex, '#123456');
    expect(error.textContent).toBe('');
    expect(error.hidden).toBe(false);
  });

  it('announces logo errors through an alert', () => {
    const studio = mount();
    const logoError = q(studio, '[data-ref="logoError"]');
    expect(logoError.getAttribute('role')).toBe('alert');
    studio.showLogoError('Could not capture the logo.');
    expect(logoError.textContent).toBe('Could not capture the logo.');
    studio.showLogoError('');
    expect(logoError.textContent).toBe('');
  });

  it('keeps host status in a polite status region', () => {
    const studio = mount();
    const status = q(studio, '[data-ref="status"]');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('does not re-announce unchanged contrast notices on every edit', async () => {
    vi.useFakeTimers();
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    studio.spec = { ...SPEC, colors: { primary: '#e8590c' } };
    await vi.advanceTimersByTimeAsync(200);
    const notices = q(studio, '[data-ref="notices"]');
    expect(notices.getAttribute('role')).toBe('status');
    expect(q(studio, '[data-ref="fixedNotice"]').hidden).toBe(false);

    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(notices, { subtree: true, childList: true, characterData: true, attributes: true });
    // An edit that leaves the warnings as they were (secondary is not in TOKEN_MAP).
    typeHex(row(studio, 'secondary').hex, '#336699');
    await vi.advanceTimersByTimeAsync(200);
    await Promise.resolve();
    expect(mutations).toEqual([]);

    typeHex(row(studio, 'primary').hex, '#1f3a5f');
    await vi.advanceTimersByTimeAsync(200);
    await Promise.resolve();
    expect(mutations.length).toBeGreaterThan(0);
    expect(q(studio, '[data-ref="fixedNotice"]').hidden).toBe(true);
    observer.disconnect();
  });
});

describe('studio accessibility: styles', () => {
  it('keeps motion behind prefers-reduced-motion', () => {
    expect(STUDIO_CSS).not.toMatch(/animation\s*:/);
    const transitions = STUDIO_CSS.split('@media (prefers-reduced-motion: no-preference)');
    expect(transitions[0]).not.toMatch(/transition\s*:/);
  });

  it('keeps focused controls clear of the sticky footer (2.4.11)', () => {
    expect(STUDIO_CSS).toContain('scroll-margin-bottom: calc(var(--_footer-space, 80px) + 8px)');
  });

  it('gives an empty picker a 3:1 outline (1.4.11)', () => {
    expect(STUDIO_CSS).toContain('.swatch:has(.pick.empty) { box-shadow: 0 0 0 1px var(--_input-border); }');
  });

  it('shows a focus outline on every focusable element', () => {
    expect(STUDIO_CSS).toContain(':focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }');
    expect(STUDIO_CSS).not.toMatch(/outline:\s*(none|0)/);
  });
});
