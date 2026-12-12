import type { ThemeSpec } from '@right-label/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RightLabelStudioElement } from './element.js';
import { frame, mount, q, record, row, SPEC, TOKEN_MAP, typeHex } from './test-helpers.js';

function lastSpec(events: { type: string; detail: unknown }[], type = 'theme-change'): ThemeSpec {
  const found = events.filter((event) => event.type === type).at(-1);
  const detail = found?.detail as { spec: ThemeSpec } | undefined;
  if (detail === undefined) throw new Error(`no ${type}`);
  return detail.spec;
}

afterEach((): void => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('<right-label-studio> structure', () => {
  it('renders into an open shadow root with an adopted stylesheet', () => {
    const studio = mount();
    expect(studio).toBeInstanceOf(RightLabelStudioElement);
    expect(studio.shadowRoot?.adoptedStyleSheets.length).toBe(1);
    expect(studio.shadowRoot?.querySelector('style')).toBeNull();
    const labels = [...(studio.shadowRoot?.querySelectorAll('.row .name') ?? [])].map((el) => el.textContent);
    expect(labels).toEqual(['Primary', 'Secondary', 'Accent', 'Surface', 'Text']);
  });

  it('labels every hex field and picker', () => {
    const studio = mount();
    const { hex, pick, clear } = row(studio, 'primary');
    expect(q<HTMLLabelElement>(studio, '[data-role="primary"] label').htmlFor).toBe(hex.id);
    expect(pick.getAttribute('aria-label')).toBe('Primary color picker, no color set');
    studio.tokenMap = TOKEN_MAP;
    expect(pick.getAttribute('aria-label')).toBe('Primary color picker');
    expect(clear.getAttribute('aria-label')).toBe('Reset Primary to unchanged');
  });

  it('shows the origin chip and coverage meter only when known', () => {
    const studio = mount();
    expect(q(studio, '[data-ref="origin"]').hidden).toBe(true);
    expect(q(studio, '[data-ref="coverage"]').hidden).toBe(true);
    studio.origin = 'app.example.com';
    studio.tokenMap = TOKEN_MAP;
    expect(studio.getAttribute('origin')).toBe('app.example.com');
    expect(q(studio, '[data-ref="originText"]').textContent).toBe('app.example.com');
    const meter = q(studio, '[role="meter"]');
    expect(meter.getAttribute('aria-valuenow')).toBe('86');
    expect(meter.getAttribute('aria-valuetext')).toBe('86 percent of colored surface is themeable');
    expect(q(studio, '[data-ref="coverage"]').hidden).toBe(false);
  });

  it('describes detection per role and the header slot size', () => {
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    studio.spec = { ...SPEC, colors: { primary: '#000000', secondary: '#111111', accent: '#222222' } };
    expect(row(studio, 'primary').detect.textContent).toBe('--primary');
    expect(row(studio, 'primary').detect.classList.contains('mono')).toBe(true);
    expect(row(studio, 'accent').detect.textContent).toBe('3 hard-coded colors');
    expect(row(studio, 'secondary').detect.textContent).toBe('Not detected');
    expect(row(studio, 'surface').detect.textContent).toBe('Unchanged');
    expect(row(studio, 'surface').hex.value).toBe('#FFFFFF');
    expect(row(studio, 'surface').hex.classList.contains('unchanged')).toBe(true);
    expect(q(studio, '[data-ref="logoHelp"]').textContent).toBe(
      'Fits the header slot at 132 × 28 px. Favicon follows the same file.',
    );
  });

  it('reorders actions for the embedded variant so tab order matches the layout', () => {
    const studio = mount();
    studio.variant = 'embedded';
    const buttons = [...q(studio, '[data-ref="buttons"]').querySelectorAll('button')].filter((b) => !b.hidden);
    expect(buttons.map((b) => b.textContent)).toEqual(['Save theme', 'Reset to default']);
    expect(q(studio, '[data-ref="logoCard"]').contains(q(studio, '[data-ref="replace"]'))).toBe(true);
    expect(q(studio, '[data-ref="replace"]').textContent).toBe('Replace');
    expect(q(studio, '[data-ref="logoHeading"]').getAttribute('aria-level')).toBe('3');
  });
});

describe('<right-label-studio> editing', () => {
  it('does not fire theme-change when the host sets spec', async () => {
    const studio = mount();
    const events = record(studio);
    studio.spec = SPEC;
    await frame();
    expect(events).toEqual([]);
    expect(row(studio, 'primary').hex.value).toBe('#1F3A5F');
  });

  it('commits a valid hex on Enter, normalised, as one coalesced theme-change', async () => {
    const studio = mount();
    studio.spec = SPEC;
    const events = record(studio);
    const { hex } = row(studio, 'secondary');
    typeHex(hex, 'rgb(255, 0, 0)');
    typeHex(row(studio, 'accent').hex, '#0f0');
    await frame();
    expect(events.filter((e) => e.type === 'theme-change')).toHaveLength(1);
    expect(lastSpec(events).colors).toEqual({ primary: '#1f3a5f', secondary: '#ff0000', accent: '#00ff00' });
    expect(hex.value).toBe('#FF0000');
    expect(hex.hasAttribute('aria-invalid')).toBe(false);
  });

  it('marks an invalid hex accessibly and keeps the spec', async () => {
    const studio = mount();
    studio.spec = SPEC;
    const events = record(studio);
    const { hex, error } = row(studio, 'primary');
    typeHex(hex, 'not-a-color');
    await frame();
    expect(hex.getAttribute('aria-invalid')).toBe('true');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('Enter a color like #1F3A5F.');
    expect(hex.getAttribute('aria-describedby')).toContain(error.id);
    expect(events).toEqual([]);
    expect(studio.spec.colors.primary).toBe('#1f3a5f');
    typeHex(hex, 'whatever', 'Escape');
    expect(hex.value).toBe('#1F3A5F');
    expect(hex.hasAttribute('aria-invalid')).toBe(false);
  });

  it('does not set an unchanged role when its field is committed untouched', async () => {
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    const events = record(studio);
    const { hex } = row(studio, 'surface');
    hex.focus();
    hex.dispatchEvent(new Event('change'));
    await frame();
    expect(events).toEqual([]);
  });

  it('edits live from the colour picker', async () => {
    const studio = mount();
    const events = record(studio);
    const { pick, hex } = row(studio, 'text');
    pick.value = '#123456';
    pick.dispatchEvent(new Event('input', { bubbles: true }));
    await frame();
    expect(lastSpec(events).colors).toEqual({ text: '#123456' });
    expect(hex.value).toBe('#123456');
  });

  it('clears a role back to unchanged and keeps focus in the row', async () => {
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    studio.spec = SPEC;
    const events = record(studio);
    const { clear, hex, detect } = row(studio, 'primary');
    expect(clear.hidden).toBe(false);
    clear.click();
    await frame();
    expect(lastSpec(events).colors).toEqual({});
    expect(clear.hidden).toBe(true);
    expect(detect.textContent).toBe('Unchanged');
    expect(hex.value).toBe('#2563EB');
    expect(studio.shadowRoot?.activeElement).toBe(hex);
  });

  it('Reset restores the spec the host last set', async () => {
    const studio = mount();
    studio.spec = SPEC;
    typeHex(row(studio, 'primary').hex, '#ff0000');
    const events = record(studio);
    q<HTMLButtonElement>(studio, '[data-ref="reset"]').click();
    await frame();
    expect(lastSpec(events)).toEqual(SPEC);
    expect(row(studio, 'primary').hex.value).toBe('#1F3A5F');
  });

  it('Save and Export fire with the current spec; capture only when allowed', () => {
    const studio = mount();
    studio.spec = SPEC;
    const events = record(studio);
    q<HTMLButtonElement>(studio, '[data-ref="save"]').click();
    q<HTMLButtonElement>(studio, '[data-ref="export"]').click();
    expect(lastSpec(events, 'theme-save')).toEqual(SPEC);
    expect(lastSpec(events, 'theme-export')).toEqual(SPEC);
    const capture = q<HTMLButtonElement>(studio, '[data-ref="capture"]');
    expect(capture.hidden).toBe(true);
    studio.canCapture = true;
    expect(capture.hidden).toBe(false);
    capture.click();
    expect(events.at(-1)).toEqual({ type: 'logo-capture', detail: null });
  });

  it('renders status politely and reveals slotted host actions', async () => {
    const studio = mount();
    studio.status = 'Ready.';
    const status = q(studio, '[data-ref="status"]');
    expect(status.textContent).toBe('Ready.');
    expect(status.getAttribute('aria-live')).toBe('polite');
    const button = document.createElement('button');
    button.slot = 'actions';
    studio.append(button);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(q(studio, '[data-ref="hostActions"]').hidden).toBe(false);
  });
});

describe('<right-label-studio> contrast notice', () => {
  it('reports a corrected pair after the debounce, and clears when fixed', async () => {
    vi.useFakeTimers();
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    studio.spec = { ...SPEC, colors: { primary: '#e8590c' } };
    const fixed = q(studio, '[data-ref="fixedNotice"]');
    expect(fixed.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(fixed.hidden).toBe(false);
    expect(q(studio, '[data-ref="fixedText"]').textContent).toBe(
      'White button text on Primary was 3.5:1. Labels now use dark text at 5.8:1.',
    );
    expect(q(studio, '[data-ref="notices"]').getAttribute('role')).toBe('status');
    studio.spec = SPEC;
    await vi.advanceTimersByTimeAsync(200);
    expect(fixed.hidden).toBe(true);
  });

  it('says when the page has nothing to theme, and clears once a brand role is known', async () => {
    vi.useFakeTimers();
    const studio = mount();
    studio.tokenMap = { ...TOKEN_MAP, roles: { surface: { source: '#ffffff', variables: [], literals: [] } } };
    studio.spec = { ...SPEC, colors: { primary: '#e8590c' } };
    await vi.advanceTimersByTimeAsync(200);
    const empty = q(studio, '[data-ref="emptyNotice"]');
    expect(empty.hidden).toBe(false);
    expect(empty.classList.contains('notice-warn')).toBe(true);
    expect(q(studio, '[data-ref="emptyText"]').textContent).toContain('No brand color was found on this page that a theme can change');
    expect(q(studio, '[data-ref="notices"]').classList.contains('has-items')).toBe(true);
    studio.tokenMap = TOKEN_MAP;
    await vi.advanceTimersByTimeAsync(200);
    expect(empty.hidden).toBe(true);
  });

  it('shows a distinct warning for pairs it cannot fix', async () => {
    vi.useFakeTimers();
    const studio = mount();
    studio.tokenMap = TOKEN_MAP;
    studio.spec = { ...SPEC, colors: { accent: '#f2b705' } };
    await vi.advanceTimersByTimeAsync(200);
    expect(q(studio, '[data-ref="warnNotice"]').hidden).toBe(false);
    expect(q(studio, '[data-ref="warnText"]').textContent).toContain('White button text on Accent is 1.8:1; 4.5:1 is needed.');
    expect(q(studio, '[data-ref="fixedNotice"]').hidden).toBe(true);
  });
});
