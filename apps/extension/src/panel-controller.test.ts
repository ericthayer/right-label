import { emptyThemeSpec, svgDataUrl, type ThemeSpec, type TokenMap } from '@right-label/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ContentMessage, PanelMessage } from './messages.js';
import { PanelController, type PanelElements, type StudioLike } from './panel-controller.js';
import { isEnabled, loadTheme, saveTheme, setEnabled } from './storage.js';
import { installFakeChrome, type FakeChrome } from './test/fake-chrome.js';

const ORIGIN = 'https://app.example.com';
const PATTERN = 'https://app.example.com/*';
const tokenMap: TokenMap = { version: 1, pinned: false, roles: {}, logoSlots: [] };
/** A PNG signature and IHDR header (120 × 32): enough for the logo policy's sniff. */
const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAgAAAAAAAAAAAA';
const saved: ThemeSpec = { ...emptyThemeSpec('Saved'), colors: { primary: '#00ff00' } };

class FakeStudio extends EventTarget implements StudioLike {
  spec: ThemeSpec = emptyThemeSpec();
  tokenMap: TokenMap | null = null;
  status = '';
  origin = '';
  canCapture = false;
  currentLogoSrc: string | null = null;

  emit(type: 'theme-change' | 'theme-save' | 'theme-export', spec: ThemeSpec): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { spec } }));
  }
}

interface Harness {
  readonly controller: PanelController;
  readonly studio: FakeStudio;
  readonly el: PanelElements;
  /** Runs the coalesced apply, if one is scheduled. */
  flushFrame(): void;
}

let fake: FakeChrome;
/** What the fake page answers; tests override per case. */
let page: (message: PanelMessage) => ContentMessage;

function setup(): Harness {
  const studio = new FakeStudio();
  const enableButton = document.createElement('button');
  const autoApply = document.createElement('input');
  autoApply.type = 'checkbox';
  const el: PanelElements = { studio, enableButton, autoApply };
  const frames: (() => void)[] = [];
  const controller = new PanelController(el, {
    schedule: (run: () => void): void => {
      frames.push(run);
    },
  });
  return {
    controller,
    studio,
    el,
    flushFrame: (): void => {
      for (const run of frames.splice(0)) run();
    },
  };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function applies(): ThemeSpec[] {
  return fake.sent
    .map((entry) => entry.message as PanelMessage)
    .flatMap((message) => (message.type === 'apply' ? [message.spec] : []));
}

beforeEach((): void => {
  fake = installFakeChrome();
  fake.tabs = [{ id: 1, url: `${ORIGIN}/dashboard`, active: true }];
  page = (message: PanelMessage): ContentMessage => {
    switch (message.type) {
      case 'ping':
        return { type: 'pong' };
      case 'detect':
        return { type: 'detected', tokenMap };
      case 'apply':
        return { type: 'applied', warnings: [] };
      case 'remove':
        return { type: 'removed' };
      case 'capture-logo':
        return { type: 'logo', src: LOGO };
    }
  };
  fake.onInject = (tabId: number): void => {
    fake.receivers.set(tabId, async (message: unknown): Promise<unknown> => page(message as PanelMessage));
  };
});

describe('PanelController access', () => {
  it('is ready on a granted origin: injects, detects, loads an empty spec', async () => {
    fake.granted.add(PATTERN);
    const { controller, studio, el } = setup();
    await controller.start();
    expect(fake.injections).toEqual([1]);
    expect(studio.tokenMap).toEqual(tokenMap);
    expect(studio.spec).toEqual(emptyThemeSpec());
    expect(studio.status).toBe(`Ready on ${ORIGIN}.`);
    expect(el.enableButton.hidden).toBe(true);
    expect(el.autoApply.disabled).toBe(false);
  });

  it('asks for permission when the page cannot be scripted, then proceeds once granted', async () => {
    const { controller, studio, el } = setup();
    await controller.start();
    expect(el.enableButton.hidden).toBe(false);
    expect(studio.status).toContain('needs your permission');
    expect(studio.tokenMap).toBeNull();

    el.enableButton.click();
    await settle();
    expect(fake.requested).toEqual([PATTERN]);
    expect(el.enableButton.hidden).toBe(true);
    expect(studio.tokenMap).toEqual(tokenMap);
  });

  it('reports a declined permission request', async () => {
    fake.requestAnswer = false;
    const { controller, studio, el } = setup();
    await controller.start();
    el.enableButton.click();
    await settle();
    expect(studio.status).toBe(`Permission for ${ORIGIN} was not granted.`);
    expect(el.enableButton.hidden).toBe(false);
    expect(fake.injections).toEqual([]);
  });

  it('works through activeTab but still offers persistent access', async () => {
    fake.activeTabGrants.add(1);
    const { controller, studio, el } = setup();
    await controller.start();
    expect(studio.tokenMap).toEqual(tokenMap);
    expect(el.enableButton.hidden).toBe(false);
    expect(studio.status).toContain('for this visit');
  });

  it.each([
    ['chrome://extensions/', 'Browser pages cannot be themed'],
    ['https://chromewebstore.google.com/', 'Chrome Web Store cannot be themed'],
    ['file:///tmp/index.html', 'Local files are not supported'],
    [undefined, 'has no access to this tab'],
  ])('explains why %s cannot be themed', async (url, text) => {
    fake.tabs = url === undefined ? [{ id: 1, active: true }] : [{ id: 1, url, active: true }];
    const { controller, studio, el } = setup();
    await controller.start();
    expect(studio.status).toContain(text);
    expect(studio.origin).toBe('');
    expect(el.enableButton.hidden).toBe(true);
    expect(el.autoApply.disabled).toBe(true);
    expect(fake.injections).toEqual([]);
  });

  it('follows tab switches and re-injects after navigation', async () => {
    fake.granted.add(PATTERN);
    fake.granted.add('https://other.example.com/*');
    fake.tabs.push({ id: 2, url: 'https://other.example.com/', active: false });
    await saveTheme('https://other.example.com', saved);
    const { controller, studio, el } = setup();
    await controller.start();

    fake.tabs = fake.tabs.map((tab) => ({ ...tab, active: tab.id === 2 }));
    fake.onActivated.emit({ tabId: 2, windowId: 1 });
    await settle();
    expect(studio.status).toBe('Ready on https://other.example.com.');
    expect(studio.spec).toEqual(saved);

    fake.receivers.delete(2); // navigation tears the content script down
    fake.onUpdated.emit(2, { status: 'complete' }, { id: 2, active: true });
    await settle();
    expect(fake.injections).toEqual([1, 2, 2]);
  });
});

describe('PanelController theming', () => {
  beforeEach((): void => {
    fake.granted.add(PATTERN);
  });

  it('loads and applies a saved, enabled theme on open', async () => {
    await saveTheme(ORIGIN, saved);
    await setEnabled(ORIGIN, true);
    const { controller, studio, el } = setup();
    await controller.start();
    expect(studio.spec).toEqual(saved);
    expect(el.autoApply.checked).toBe(true);
    expect(applies()).toEqual([saved]);
  });

  it('loads but does not apply a saved theme that is disabled', async () => {
    await saveTheme(ORIGIN, saved);
    const { controller, studio } = setup();
    await controller.start();
    expect(studio.spec).toEqual(saved);
    expect(applies()).toEqual([]);
  });

  it('coalesces rapid edits into one apply of the latest spec', async () => {
    const { controller, studio, flushFrame, el } = setup();
    await controller.start();
    const a: ThemeSpec = { ...emptyThemeSpec('A') };
    const b: ThemeSpec = { ...emptyThemeSpec('B') };
    studio.emit('theme-change', a);
    studio.emit('theme-change', b);
    flushFrame();
    await settle();
    expect(applies()).toEqual([b]);
    expect(studio.status).toBe('Theme applied.');
  });

  it('shows errors from detect and apply without crashing', async () => {
    page = (message: PanelMessage): ContentMessage =>
      message.type === 'ping' ? { type: 'pong' } : { type: 'error', message: `not implemented: ${message.type}` };
    const { controller, studio, flushFrame, el } = setup();
    await controller.start();
    expect(studio.tokenMap).toBeNull();
    expect(studio.status).toContain('not implemented: detect');

    studio.emit('theme-change', saved);
    flushFrame();
    await settle();
    expect(studio.status).toBe('Could not apply the theme: not implemented: apply.');
  });

  it('persists on theme-save and turns auto-apply on', async () => {
    const { controller, studio, el } = setup();
    await controller.start();
    studio.emit('theme-save', saved);
    await settle();
    expect(await loadTheme(ORIGIN)).toEqual(saved);
    expect(await isEnabled(ORIGIN)).toBe(true);
    expect(el.autoApply.checked).toBe(true);
  });

  it('ignores events whose detail is not a ThemeSpec', async () => {
    const { controller, studio, flushFrame } = setup();
    await controller.start();
    studio.dispatchEvent(new CustomEvent('theme-change', { detail: { spec: { version: 2 } } }));
    studio.dispatchEvent(new CustomEvent('theme-save', { detail: null }));
    flushFrame();
    await settle();
    expect(applies()).toEqual([]);
    expect(await loadTheme(ORIGIN)).toBeNull();
  });

  it('keeps unsaved edits across a reload of the same origin', async () => {
    const { controller, studio, flushFrame } = setup();
    await controller.start();
    const draft: ThemeSpec = { ...emptyThemeSpec('Draft'), colors: { accent: '#123456' } };
    studio.spec = draft;
    studio.emit('theme-change', draft);
    flushFrame();
    await settle();

    fake.receivers.delete(1);
    fake.onUpdated.emit(1, { status: 'complete' }, { id: 1, active: true });
    await settle();
    expect(studio.spec).toEqual(draft);
    expect(applies()).toEqual([draft, draft]);
  });

  it('removes the theme when auto-apply is switched off', async () => {
    await saveTheme(ORIGIN, saved);
    await setEnabled(ORIGIN, true);
    const { controller, el } = setup();
    await controller.start();
    el.autoApply.checked = false;
    el.autoApply.dispatchEvent(new Event('change'));
    await settle();
    expect(await isEnabled(ORIGIN)).toBe(false);
    expect(fake.sent.at(-1)?.message).toEqual({ type: 'remove' });
  });
});

describe('PanelController studio integration', () => {
  beforeEach((): void => {
    fake.granted.add(PATTERN);
  });

  it('sets the origin chip, enables capture and shows the host logo after detection', async () => {
    const { controller, studio } = setup();
    await controller.start();
    expect(studio.origin).toBe('app.example.com');
    expect(studio.canCapture).toBe(true);
    expect(studio.currentLogoSrc).toBe(LOGO);
    const kinds = fake.sent.map((entry) => (entry.message as PanelMessage).type);
    expect(kinds.indexOf('capture-logo')).toBeGreaterThan(kinds.indexOf('detect'));
  });

  it('drops a host logo that is not an image URL', async () => {
    page = ((base) =>
      (message: PanelMessage): ContentMessage =>
        message.type === 'capture-logo' ? { type: 'logo', src: 'javascript:alert(1)' } : base(message))(page);
    const { controller, studio } = setup();
    await controller.start();
    expect(studio.currentLogoSrc).toBeNull();
  });

  it('puts a captured logo into header and favicon, then previews it', async () => {
    const { controller, studio, flushFrame } = setup();
    await controller.start();
    studio.spec = { ...emptyThemeSpec('Mine'), colors: { primary: '#123456' } };
    studio.dispatchEvent(new CustomEvent('logo-capture', { detail: null }));
    await settle();
    flushFrame();
    await settle();
    const expected: ThemeSpec = {
      ...emptyThemeSpec('Mine'),
      colors: { primary: '#123456' },
      logos: { header: { src: LOGO }, favicon: { src: LOGO } },
    };
    expect(studio.spec).toEqual(expected);
    expect(applies().at(-1)).toEqual(expected);
  });

  it('sanitises a captured inline SVG logo, and refuses one outside the policy', async () => {
    const { controller, studio } = setup();
    await controller.start();
    const markup = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><path d="M0 0"/></svg>';
    page = (): ContentMessage => ({ type: 'logo', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}` });
    studio.dispatchEvent(new CustomEvent('logo-capture', { detail: null }));
    await settle();
    expect(studio.spec.logos.header?.src).toBe(svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'));

    page = (): ContentMessage => ({ type: 'logo', src: 'http://plain.example/logo.png' });
    studio.dispatchEvent(new CustomEvent('logo-capture', { detail: null }));
    await settle();
    expect(studio.status).toBe("Could not use this page's logo. Logo URLs must use https: (got http:).");
  });

  it('reports a page without a usable logo', async () => {
    const { controller, studio } = setup();
    await controller.start();
    page = (): ContentMessage => ({ type: 'logo', src: null });
    studio.dispatchEvent(new CustomEvent('logo-capture', { detail: null }));
    await settle();
    expect(studio.status).toBe('No logo found on this page.');
    expect(studio.spec.logos).toEqual({});
  });

  it('exports through theme-export', async () => {
    const created: Blob[] = [];
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource): string => {
      if (blob instanceof Blob) created.push(blob);
      return 'blob:theme';
    };
    try {
      const { controller, studio } = setup();
      await controller.start();
      studio.emit('theme-export', saved);
      expect(created).toHaveLength(1);
      expect(JSON.parse(await created[0]!.text())).toEqual(saved);
    } finally {
      URL.createObjectURL = createObjectURL;
    }
  });
});
