import { emptyThemeSpec } from '@right-label/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureContentScript, sendToTab } from './client.js';
import { reapplySavedTheme } from './reapply.js';
import { saveTheme, setEnabled } from './storage.js';
import { classifyUrl } from './tabs.js';
import { installFakeChrome, type FakeChrome } from './test/fake-chrome.js';

const ORIGIN = 'https://app.example.com';
const PATTERN = 'https://app.example.com/*';

let fake: FakeChrome;
beforeEach((): void => {
  fake = installFakeChrome();
  fake.tabs = [{ id: 1, url: `${ORIGIN}/dashboard`, active: true }];
  // A well-behaved content script: answers ping, applies anything.
  fake.onInject = (tabId: number): void => {
    fake.receivers.set(tabId, async (message: unknown): Promise<unknown> => {
      const type = (message as { type: string }).type;
      return type === 'ping' ? { type: 'pong' } : { type: 'applied', warnings: [] };
    });
  };
});

describe('sendToTab', () => {
  it('turns a missing receiver into an error message', async () => {
    const reply = await sendToTab(1, { type: 'detect' });
    expect(reply).toEqual({
      type: 'error',
      message: 'Could not establish connection. Receiving end does not exist.',
    });
  });

  it('rejects replies that are not ContentMessages', async () => {
    fake.receivers.set(1, async (): Promise<unknown> => ({ type: 'detected' }));
    expect((await sendToTab(1, { type: 'detect' })).type).toBe('error');
    fake.receivers.set(1, async (): Promise<unknown> => undefined);
    expect((await sendToTab(1, { type: 'detect' })).type).toBe('error');
  });

  it('accepts a detected token map only when it is structurally valid', async () => {
    const tokenMap = { version: 1, pinned: false, roles: {}, logoSlots: [], coverage: 0.4 };
    fake.receivers.set(1, async (): Promise<unknown> => ({ type: 'detected', tokenMap }));
    expect(await sendToTab(1, { type: 'detect' })).toEqual({ type: 'detected', tokenMap });
    const malformed: unknown[] = [
      {},
      { ...tokenMap, roles: { font: {} } },
      { ...tokenMap, logoSlots: [{ kind: 'header', selector: 'img', technique: 'script', width: 1, height: 1 }] },
      { ...tokenMap, coverage: 2 },
    ];
    for (const bad of malformed) {
      fake.receivers.set(1, async (): Promise<unknown> => ({ type: 'detected', tokenMap: bad }));
      expect(await sendToTab(1, { type: 'detect' })).toEqual({ type: 'error', message: 'The page sent an unexpected reply.' });
    }
  });
});

describe('ensureContentScript', () => {
  it('injects once and is a no-op while the script is alive', async () => {
    fake.granted.add(PATTERN);
    expect(await ensureContentScript(1)).toEqual({ ok: true });
    expect(await ensureContentScript(1)).toEqual({ ok: true });
    expect(fake.injections).toEqual([1]);
  });

  it('re-injects after a navigation dropped the script', async () => {
    fake.granted.add(PATTERN);
    await ensureContentScript(1);
    fake.receivers.delete(1);
    await ensureContentScript(1);
    expect(fake.injections).toEqual([1, 1]);
  });

  it('fails cleanly without access to the page', async () => {
    expect(await ensureContentScript(1)).toEqual({ ok: false, message: 'Cannot access contents of the page.' });
  });

  it('fails when the injected script never answers', async () => {
    fake.granted.add(PATTERN);
    fake.onInject = (): void => undefined;
    expect(await ensureContentScript(1)).toMatchObject({ ok: false });
  });
});

describe('classifyUrl', () => {
  it('describes sites by origin and port-less pattern', () => {
    expect(classifyUrl('http://localhost:3000/x?y')).toEqual({
      kind: 'site',
      origin: 'http://localhost:3000',
      pattern: 'http://localhost/*',
    });
  });

  it.each([
    [undefined, { kind: 'unknown' }],
    ['chrome://extensions/', { kind: 'restricted', reason: 'browser-page' }],
    ['chrome-extension://abc/sidepanel.html', { kind: 'restricted', reason: 'browser-page' }],
    ['about:blank', { kind: 'restricted', reason: 'browser-page' }],
    ['https://chromewebstore.google.com/detail/x', { kind: 'restricted', reason: 'web-store' }],
    ['https://chrome.google.com/webstore/detail/x', { kind: 'restricted', reason: 'web-store' }],
    ['file:///home/me/index.html', { kind: 'restricted', reason: 'file' }],
    ['ftp://example.com/', { kind: 'restricted', reason: 'unsupported-scheme' }],
  ])('classifies %s', (url, expected) => {
    expect(classifyUrl(url)).toEqual(expected);
  });
});

describe('reapplySavedTheme', () => {
  const spec = emptyThemeSpec('Acme');
  const url = `${ORIGIN}/dashboard`;

  it('applies a saved, enabled theme where permission exists', async () => {
    fake.granted.add(PATTERN);
    await saveTheme(ORIGIN, spec);
    await setEnabled(ORIGIN, true);
    expect(await reapplySavedTheme(1, 'complete', url)).toBe('applied');
    expect(fake.sent.at(-1)).toEqual({ tabId: 1, message: { type: 'apply', spec } });
  });

  it('does nothing while loading, off-site, without permission, or without an enabled theme', async () => {
    await saveTheme(ORIGIN, spec);
    await setEnabled(ORIGIN, true);
    expect(await reapplySavedTheme(1, 'loading', url)).toBe('not-loaded');
    expect(await reapplySavedTheme(1, 'complete', undefined)).toBe('not-a-site');
    expect(await reapplySavedTheme(1, 'complete', 'chrome://settings/')).toBe('not-a-site');
    // activeTab alone must not trigger auto-apply.
    fake.activeTabGrants.add(1);
    expect(await reapplySavedTheme(1, 'complete', url)).toBe('no-permission');
    fake.granted.add(PATTERN);
    await setEnabled(ORIGIN, false);
    expect(await reapplySavedTheme(1, 'complete', url)).toBe('no-theme');
    expect(fake.injections).toEqual([]);
  });

  it('reports an apply error from the page instead of throwing', async () => {
    fake.granted.add(PATTERN);
    await saveTheme(ORIGIN, spec);
    await setEnabled(ORIGIN, true);
    fake.onInject = (tabId: number): void => {
      fake.receivers.set(tabId, async (message: unknown): Promise<unknown> => {
        const type = (message as { type: string }).type;
        return type === 'ping' ? { type: 'pong' } : { type: 'error', message: 'not implemented: applyTheme' };
      });
    };
    expect(await reapplySavedTheme(1, 'complete', url)).toBe('apply-failed');
  });
});
