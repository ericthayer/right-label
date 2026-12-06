import type { ThemeSpec, TokenMap } from '@right-label/core';
import type { DetectOptions } from '@right-label/detect';
import type { ApplyOptions, ThemeHandle } from '@right-label/runtime';
import { captureHeaderLogo } from './logo-capture.js';
import {
  errorText,
  isFetchStylesheetResponse,
  isPanelMessage,
  type ContentMessage,
  type FetchStylesheetRequest,
  type PanelMessage,
} from './messages.js';

/** The detect/runtime entry points, injected so the handler is testable. */
export interface ContentDeps {
  readonly document: Document;
  readonly detect: (root: Document, options?: DetectOptions) => Promise<TokenMap>;
  readonly apply: (spec: ThemeSpec, options?: ApplyOptions) => Promise<ThemeHandle>;
  readonly fetchStylesheet: (href: string) => Promise<string>;
  /** Fetch used to inline the logo image; defaults to the page's `fetch`. */
  readonly fetchImage?: typeof fetch;
}

export type ContentHandler = (message: PanelMessage) => Promise<ContentMessage>;

/** Asks the service worker for a stylesheet the page cannot read itself. */
export async function fetchStylesheetViaWorker(href: string): Promise<string> {
  const request: FetchStylesheetRequest = { type: 'fetch-stylesheet', href };
  const reply: unknown = await chrome.runtime.sendMessage(request);
  if (!isFetchStylesheetResponse(reply)) throw new Error(`No stylesheet response for ${href}`);
  if (!reply.ok) throw new Error(`${reply.error}: ${reply.message}`);
  return reply.text;
}

/**
 * Builds the per-document message handler. It owns the `ThemeHandle` and the
 * last detected `TokenMap`, runs requests strictly one at a time, and turns
 * every failure (including synchronous throws) into an 'error' message.
 */
export function createContentHandler(deps: ContentDeps): ContentHandler {
  let handle: ThemeHandle | null = null;
  let tokenMap: TokenMap | null = null;
  /** The host's own logo, captured before any theme could restyle it. */
  let hostLogo: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function run(message: PanelMessage): Promise<ContentMessage> {
    switch (message.type) {
      case 'ping':
        return { type: 'pong' };
      case 'detect': {
        // While a theme is applied the page shows themed colours; the map
        // captured before theming is the truthful one.
        tokenMap = handle?.tokenMap ?? (await deps.detect(deps.document, { fetchStylesheet: deps.fetchStylesheet }));
        return { type: 'detected', tokenMap };
      }
      case 'apply': {
        if (handle !== null) {
          handle.update(message.spec);
        } else {
          const base: ApplyOptions = { fetchStylesheet: deps.fetchStylesheet };
          handle = await deps.apply(message.spec, tokenMap === null ? base : { ...base, tokenMap });
        }
        return { type: 'applied', warnings: handle.warnings };
      }
      case 'capture-logo': {
        if (hostLogo !== null && handle !== null) return { type: 'logo', src: hostLogo };
        tokenMap ??= await deps.detect(deps.document, { fetchStylesheet: deps.fetchStylesheet });
        const src = await captureHeaderLogo(deps.document, handle?.tokenMap ?? tokenMap, deps.fetchImage);
        if (handle === null) hostLogo = src;
        return { type: 'logo', src };
      }
      case 'remove': {
        const current = handle;
        handle = null;
        current?.remove();
        return { type: 'removed' };
      }
    }
  }

  return (message: PanelMessage): Promise<ContentMessage> => {
    const result = queue.then(async (): Promise<ContentMessage> => {
      try {
        return await run(message);
      } catch (error) {
        return { type: 'error', message: errorText(error) };
      }
    });
    queue = result;
    return result;
  };
}

type GuardedScope = typeof globalThis & { __rightLabelContentInstalled?: true };

/**
 * Registers the message listener once per document. `executeScript` may run
 * the bundle again (two injectors racing, or a re-open of the panel); later
 * runs are no-ops. Returns whether this call installed the listener.
 */
export function installContentScript(deps: ContentDeps, scope: GuardedScope = globalThis): boolean {
  if (scope.__rightLabelContentInstalled === true) return false;
  scope.__rightLabelContentInstalled = true;
  const handler = createContentHandler(deps);

  chrome.runtime.onMessage.addListener(
    (message: unknown, sender, sendResponse: (response: ContentMessage) => void): boolean => {
      if (sender.id !== chrome.runtime.id) return false;
      if (!isPanelMessage(message)) {
        sendResponse({ type: 'error', message: 'Unrecognised message.' });
        return false;
      }
      void (async (): Promise<void> => {
        sendResponse(await handler(message));
      })();
      return true; // keep the channel open for the async reply
    },
  );
  return true;
}
