import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleFetchStylesheet, MAX_STYLESHEET_BYTES } from './fetch-stylesheet.js';
import type { FetchStylesheetRequest, FetchStylesheetResponse } from './messages.js';
import { FAKE_EXTENSION_ID, installFakeChrome, type FakeSender } from './test/fake-chrome.js';

const contentSender: FakeSender = { id: FAKE_EXTENSION_ID, url: 'https://app.example.com/', tab: { id: 7 } };
const request: FetchStylesheetRequest = { type: 'fetch-stylesheet', href: 'https://cdn.example.com/site.css' };

function respondWith(body: BodyInit, headers: Record<string, string>, status = 200): typeof fetch {
  return vi.fn<typeof fetch>(async () => new Response(body, { status, headers }));
}

async function run(
  message: unknown,
  sender: FakeSender,
  fetchImpl: typeof fetch,
): Promise<FetchStylesheetResponse> {
  return handleFetchStylesheet(message, sender as chrome.runtime.MessageSender, fetchImpl);
}

beforeEach((): void => {
  installFakeChrome();
});

describe('handleFetchStylesheet', () => {
  it('returns CSS text and omits credentials', async () => {
    const fetchImpl = respondWith('a{color:red}', { 'content-type': 'text/css; charset=utf-8' });
    expect(await run(request, contentSender, fetchImpl)).toEqual({ ok: true, text: 'a{color:red}' });
    expect(fetchImpl).toHaveBeenCalledWith(request.href, expect.objectContaining({ credentials: 'omit' }));
  });

  it('accepts a .css URL served with a generic content type', async () => {
    const fetchImpl = respondWith('a{}', { 'content-type': 'application/octet-stream' });
    expect((await run(request, contentSender, fetchImpl)).ok).toBe(true);
  });

  it.each<[string, FakeSender]>([
    ['another extension', { ...contentSender, id: 'someone-else' }],
    ['a context without a tab', { id: FAKE_EXTENSION_ID, url: 'https://app.example.com/' }],
    ['an extension page in a tab', { ...contentSender, url: `chrome-extension://${FAKE_EXTENSION_ID}/sidepanel.html` }],
    ['a sender without a URL', { id: FAKE_EXTENSION_ID, tab: { id: 7 } }],
  ])('refuses %s', async (_name, sender) => {
    const fetchImpl = respondWith('a{}', { 'content-type': 'text/css' });
    expect(await run(request, sender, fetchImpl)).toMatchObject({ ok: false, error: 'forbidden-sender' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each(['file:///etc/passwd', 'chrome://settings/x.css', 'data:text/css,a{}', 'javascript:alert(1)', 'not a url'])(
    'refuses the URL %s',
    async (href) => {
      const fetchImpl = respondWith('a{}', { 'content-type': 'text/css' });
      expect(await run({ type: 'fetch-stylesheet', href }, contentSender, fetchImpl)).toMatchObject({
        ok: false,
        error: 'invalid-url',
      });
      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );

  it('refuses a malformed request', async () => {
    const fetchImpl = respondWith('a{}', { 'content-type': 'text/css' });
    expect(await run({ type: 'fetch-stylesheet', href: 42 }, contentSender, fetchImpl)).toMatchObject({
      ok: false,
      error: 'invalid-request',
    });
  });

  it('refuses a non-CSS response', async () => {
    const html = respondWith('<html>', { 'content-type': 'text/html' });
    expect(await run(request, contentSender, html)).toMatchObject({ ok: false, error: 'not-css' });
    const json = respondWith('{}', { 'content-type': 'application/json' });
    const jsonRequest = { type: 'fetch-stylesheet', href: 'https://api.example.com/data' };
    expect(await run(jsonRequest, contentSender, json)).toMatchObject({ ok: false, error: 'not-css' });
  });

  it('refuses a response that declares too many bytes', async () => {
    const fetchImpl = respondWith('a{}', {
      'content-type': 'text/css',
      'content-length': String(MAX_STYLESHEET_BYTES + 1),
    });
    expect(await run(request, contentSender, fetchImpl)).toMatchObject({ ok: false, error: 'too-large' });
  });

  it('refuses a body that streams past the cap without declaring it', async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(0x20);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller): void {
        sent += 1;
        if (sent > 6) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const fetchImpl = respondWith(body, { 'content-type': 'text/css' });
    expect(await run(request, contentSender, fetchImpl)).toMatchObject({ ok: false, error: 'too-large' });
  });

  it('reports HTTP and network failures as typed errors', async () => {
    const missing = respondWith('nope', { 'content-type': 'text/css' }, 404);
    expect(await run(request, contentSender, missing)).toMatchObject({ ok: false, error: 'http-status' });
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await run(request, contentSender, offline)).toEqual({
      ok: false,
      error: 'network',
      message: 'Failed to fetch',
    });
  });
});
