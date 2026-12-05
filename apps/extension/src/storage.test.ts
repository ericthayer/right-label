import { emptyThemeSpec, type ThemeSpec } from '@right-label/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { deleteTheme, isEnabled, loadEnabledTheme, loadTheme, saveTheme, setEnabled } from './storage.js';
import { installFakeChrome, type FakeChrome } from './test/fake-chrome.js';

const ORIGIN = 'https://app.example.com';
const spec: ThemeSpec = { ...emptyThemeSpec('Acme'), colors: { primary: '#ff0000' } };

let fake: FakeChrome;
beforeEach((): void => {
  fake = installFakeChrome();
});

describe('storage', () => {
  it('round-trips a theme per origin', async () => {
    await saveTheme(ORIGIN, spec);
    expect(await loadTheme(ORIGIN)).toEqual(spec);
    expect(await loadTheme('https://other.example.com')).toBeNull();
  });

  it('drops data that is not a ThemeSpec', async () => {
    fake.store.set(`spec:${ORIGIN}`, { version: 99, name: 'bad', colors: {}, logos: {} });
    expect(await loadTheme(ORIGIN)).toBeNull();
    expect(fake.store.has(`spec:${ORIGIN}`)).toBe(false);
  });

  it('rejects a spec with an unknown colour role', async () => {
    fake.store.set(`spec:${ORIGIN}`, { ...spec, colors: { font: 'Comic Sans' } });
    expect(await loadTheme(ORIGIN)).toBeNull();
  });

  it('keeps the enabled flag per origin, default off', async () => {
    expect(await isEnabled(ORIGIN)).toBe(false);
    await setEnabled(ORIGIN, true);
    expect(await isEnabled(ORIGIN)).toBe(true);
    expect(await isEnabled('https://other.example.com')).toBe(false);
    fake.store.set(`enabled:${ORIGIN}`, 'yes');
    expect(await isEnabled(ORIGIN)).toBe(false);
  });

  it('only returns an auto-apply theme when saved and enabled', async () => {
    await saveTheme(ORIGIN, spec);
    expect(await loadEnabledTheme(ORIGIN)).toBeNull();
    await setEnabled(ORIGIN, true);
    expect(await loadEnabledTheme(ORIGIN)).toEqual(spec);
  });

  it('deletes the theme and its flag', async () => {
    await saveTheme(ORIGIN, spec);
    await setEnabled(ORIGIN, true);
    await deleteTheme(ORIGIN);
    expect(await loadTheme(ORIGIN)).toBeNull();
    expect(await isEnabled(ORIGIN)).toBe(false);
  });
});
