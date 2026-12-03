import { emptyThemeSpec, type ThemeSpec, type TokenMap } from '@right-label/core';
import { detectTokenMap } from '@right-label/detect';
import { applyTheme, type ThemeHandle } from '@right-label/runtime';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import {
  createContentHandler,
  fetchStylesheetViaWorker,
  installContentScript,
  type ContentDeps,
} from './content-handler.js';
import { FAKE_EXTENSION_ID, installFakeChrome, type FakeChrome } from './test/fake-chrome.js';

const tokenMap: TokenMap = { version: 1, pinned: false, roles: {}, logoSlots: [] };
const spec: ThemeSpec = { ...emptyThemeSpec('Acme'), colors: { primary: '#ff0000' } };
const fetchStylesheet = async (): Promise<string> => '';

interface MockHandle extends ThemeHandle {
  readonly update: Mock<(spec: ThemeSpec) => void>;
  readonly remove: Mock<() => void>;
}

function makeHandle(): MockHandle {
  return {
    tokenMap,
    warnings: [],
    update: vi.fn<(spec: ThemeSpec) => void>(),
    remove: vi.fn<() => void>(),
  };
}

function makeDeps(overrides: Partial<ContentDeps> = {}): ContentDeps {
  return {
    document,
    detect: async (): Promise<TokenMap> => tokenMap,
    apply: async (): Promise<ThemeHandle> => makeHandle(),
    fetchStylesheet,
    ...overrides,
  };
}

let fake: FakeChrome;
beforeEach((): void => {
  fake = installFakeChrome();
});

describe('createContentHandler', () => {
  it('answers ping and detect', async () => {
    const detect = vi.fn(async (): Promise<TokenMap> => tokenMap);
    const handler = createContentHandler(makeDeps({ detect }));
    expect(await handler({ type: 'ping' })).toEqual({ type: 'pong' });
    expect(await handler({ type: 'detect' })).toEqual({ type: 'detected', tokenMap });
    expect(detect).toHaveBeenCalledWith(document, { fetchStylesheet });
  });

  it('applies once with the detected map, then updates the same handle', async () => {
    const handle = makeHandle();
    const apply = vi.fn(async (): Promise<ThemeHandle> => handle);
    const handler = createContentHandler(makeDeps({ apply }));
    await handler({ type: 'detect' });
    expect(await handler({ type: 'apply', spec })).toEqual({ type: 'applied', warnings: [] });
    expect(apply).toHaveBeenCalledWith(spec, { tokenMap, fetchStylesheet });

    const next: ThemeSpec = { ...spec, name: 'Next' };
    await handler({ type: 'apply', spec: next });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(handle.update).toHaveBeenCalledWith(next);
  });

  it('applies without a tokenMap when nothing was detected (auto mode)', async () => {
    const apply = vi.fn(async (): Promise<ThemeHandle> => makeHandle());
    const handler = createContentHandler(makeDeps({ apply }));
    await handler({ type: 'apply', spec });
    expect(apply).toHaveBeenCalledWith(spec, { fetchStylesheet });
  });

  it('reports the pre-theme map instead of re-detecting a themed page', async () => {
    const detect = vi.fn(async (): Promise<TokenMap> => tokenMap);
    const handler = createContentHandler(makeDeps({ detect }));
    await handler({ type: 'apply', spec });
    expect(await handler({ type: 'detect' })).toEqual({ type: 'detected', tokenMap });
    expect(detect).not.toHaveBeenCalled();
  });

  it('removes the theme and applies afresh afterwards', async () => {
    const handle = makeHandle();
    const apply = vi.fn(async (): Promise<ThemeHandle> => handle);
    const handler = createContentHandler(makeDeps({ apply }));
    expect(await handler({ type: 'remove' })).toEqual({ type: 'removed' });
    await handler({ type: 'apply', spec });
    expect(await handler({ type: 'remove' })).toEqual({ type: 'removed' });
    expect(handle.remove).toHaveBeenCalledTimes(1);
    await handler({ type: 'apply', spec });
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('runs requests in order even when apply is slow', async () => {
    const order: string[] = [];
    const handle = makeHandle();
    handle.update.mockImplementation((next: ThemeSpec): void => {
      order.push(`update:${next.name}`);
    });
    const apply = async (): Promise<ThemeHandle> => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push('apply');
      return handle;
    };
    const handler = createContentHandler(makeDeps({ apply }));
    await Promise.all([
      handler({ type: 'apply', spec }),
      handler({ type: 'apply', spec: { ...spec, name: 'B' } }),
    ]);
    expect(order).toEqual(['apply', 'update:B']);
  });

  it('surfaces errors from the real, not-yet-implemented packages', async () => {
    const handler = createContentHandler(makeDeps({ detect: detectTokenMap, apply: applyTheme }));
    const detected = await handler({ type: 'detect' });
    const applied = await handler({ type: 'apply', spec });
    // Until the other workstreams land these are 'not implemented' errors;
    // afterwards any outcome is fine as long as nothing throws.
    for (const reply of [detected, applied]) {
      if (reply.type === 'error') expect(reply.message).not.toBe('');
    }
  });

  it('turns synchronous throws and rejections into error messages', async () => {
    const handler = createContentHandler(
      makeDeps({
        detect: (): Promise<TokenMap> => {
          throw new Error('not implemented: detectTokenMap');
        },
        apply: async (): Promise<ThemeHandle> => Promise.reject(new Error('boom')),
      }),
    );
    expect(await handler({ type: 'detect' })).toEqual({ type: 'error', message: 'not implemented: detectTokenMap' });
    expect(await handler({ type: 'apply', spec })).toEqual({ type: 'error', message: 'boom' });
    expect(await handler({ type: 'ping' })).toEqual({ type: 'pong' });
  });
});

describe('installContentScript', () => {
  const sender = { id: FAKE_EXTENSION_ID };

  it('installs one listener no matter how often the bundle runs', () => {
    const scope = {} as typeof globalThis;
    expect(installContentScript(makeDeps(), scope)).toBe(true);
    expect(installContentScript(makeDeps(), scope)).toBe(false);
    expect(fake.onMessage.listeners).toHaveLength(1);
  });

  it('replies asynchronously through sendResponse', async () => {
    installContentScript(makeDeps(), {} as typeof globalThis);
    expect(await fake.deliverToRuntimeListeners({ type: 'detect' }, sender)).toEqual({ type: 'detected', tokenMap });
  });

  it('ignores other extensions and rejects malformed messages', async () => {
    installContentScript(makeDeps(), {} as typeof globalThis);
    const responses: unknown[] = [];
    const push = (response: unknown): void => {
      responses.push(response);
    };
    expect(fake.onMessage.emit({ type: 'ping' }, { id: 'someone-else' }, push)).toEqual([false]);
    expect(fake.onMessage.emit({ type: 'apply', spec: { nope: true } }, sender, push)).toEqual([false]);
    expect(responses).toEqual([{ type: 'error', message: 'Unrecognised message.' }]);
  });
});

describe('fetchStylesheetViaWorker', () => {
  it('returns the text on success', async () => {
    fake.runtimeResponder = (message: unknown): unknown => {
      expect(message).toEqual({ type: 'fetch-stylesheet', href: 'https://cdn.example.com/a.css' });
      return { ok: true, text: 'a{}' };
    };
    expect(await fetchStylesheetViaWorker('https://cdn.example.com/a.css')).toBe('a{}');
  });

  it('throws on a typed error or a missing reply', async () => {
    fake.runtimeResponder = (): unknown => ({ ok: false, error: 'not-css', message: 'nope' });
    await expect(fetchStylesheetViaWorker('https://x.example/a')).rejects.toThrow('not-css: nope');
    fake.runtimeResponder = (): unknown => undefined;
    await expect(fetchStylesheetViaWorker('https://x.example/a')).rejects.toThrow('No stylesheet response');
  });
});

describe('capture-logo', () => {
  const slotMap: TokenMap = {
    ...tokenMap,
    logoSlots: [{ kind: 'header', selector: '#host-logo', technique: 'img', width: 100, height: 20 }],
  };

  it('returns the header logo, and keeps the pre-theme logo once a theme is applied', async () => {
    document.body.innerHTML = '<img id="host-logo" src="https://app.test/logo.png">';
    const fetchImage = vi.fn(async (): Promise<Response> => {
      throw new TypeError('blocked');
    });
    const handler = createContentHandler(makeDeps({ detect: async () => slotMap, fetchImage }));
    expect(await handler({ type: 'capture-logo' })).toEqual({ type: 'logo', src: 'https://app.test/logo.png' });
    await handler({ type: 'apply', spec });
    document.body.innerHTML = '<img id="host-logo" src="https://app.test/themed.png">';
    expect(await handler({ type: 'capture-logo' })).toEqual({ type: 'logo', src: 'https://app.test/logo.png' });
    document.body.replaceChildren();
  });

  it('answers null when the page has no header logo', async () => {
    const handler = createContentHandler(makeDeps());
    expect(await handler({ type: 'capture-logo' })).toEqual({ type: 'logo', src: null });
  });
});

