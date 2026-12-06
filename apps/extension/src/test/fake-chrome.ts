/**
 * Hand-written fake of the slice of `chrome.*` this extension uses. Tests
 * call `installFakeChrome()` and then poke the returned state directly.
 */

type Listener<A extends readonly unknown[], R> = (...args: A) => R;

export class FakeEvent<A extends readonly unknown[], R = void> {
  readonly listeners: Listener<A, R>[] = [];

  addListener(listener: Listener<A, R>): void {
    this.listeners.push(listener);
  }

  removeListener(listener: Listener<A, R>): void {
    const index = this.listeners.indexOf(listener);
    if (index >= 0) this.listeners.splice(index, 1);
  }

  emit(...args: A): R[] {
    return this.listeners.map((listener) => listener(...args));
  }
}

export interface FakeTab {
  readonly id: number;
  url?: string;
  active: boolean;
}

export interface FakeSender {
  readonly id?: string;
  readonly url?: string;
  readonly tab?: { readonly id?: number };
}

type MessageListener = (message: unknown, sender: FakeSender, sendResponse: (response: unknown) => void) => boolean;
type TabReceiver = (message: unknown) => Promise<unknown>;

export const FAKE_EXTENSION_ID = 'fake-extension-id';

export class FakeChrome {
  /** chrome.storage.local contents. */
  readonly store = new Map<string, unknown>();
  /** Match patterns the user has granted. */
  readonly granted = new Set<string>();
  /** Tabs the extension may script without a grant (activeTab). */
  readonly activeTabGrants = new Set<number>();
  /** What `chrome.permissions.request` answers next. */
  requestAnswer = true;
  readonly requested: string[] = [];
  tabs: FakeTab[] = [];
  /** Content-script listeners per tab; cleared by `navigate`. */
  readonly receivers = new Map<number, TabReceiver>();
  /** Runs when `content.js` is injected into a tab. */
  onInject: (tabId: number) => void = (): void => undefined;
  readonly injections: number[] = [];
  /** Messages delivered to tabs, in order. */
  readonly sent: { readonly tabId: number; readonly message: unknown }[] = [];
  /** Answers `chrome.runtime.sendMessage` (the service worker's side). */
  runtimeResponder: (message: unknown) => unknown = (): unknown => undefined;

  readonly onMessage = new FakeEvent<Parameters<MessageListener>, boolean>();
  readonly onInstalled = new FakeEvent<[]>();
  readonly onActivated = new FakeEvent<[{ tabId: number; windowId: number }]>();
  readonly onUpdated = new FakeEvent<[number, { status?: string }, FakeTab]>();
  readonly onAdded = new FakeEvent<[{ origins?: string[] }]>();
  readonly onRemoved = new FakeEvent<[{ origins?: string[] }]>();

  readonly api = {
    runtime: {
      id: FAKE_EXTENSION_ID,
      onMessage: this.onMessage,
      onInstalled: this.onInstalled,
      sendMessage: async (message: unknown): Promise<unknown> => this.runtimeResponder(message),
    },
    storage: {
      local: {
        get: async (key: string): Promise<Record<string, unknown>> =>
          this.store.has(key) ? { [key]: structuredClone(this.store.get(key)) } : {},
        set: async (items: Record<string, unknown>): Promise<void> => {
          for (const [key, value] of Object.entries(items)) this.store.set(key, structuredClone(value));
        },
        remove: async (keys: string | string[]): Promise<void> => {
          for (const key of typeof keys === 'string' ? [keys] : keys) this.store.delete(key);
        },
      },
    },
    permissions: {
      contains: async (permissions: { origins?: string[] }): Promise<boolean> =>
        (permissions.origins ?? []).every((origin) => this.granted.has(origin)),
      request: async (permissions: { origins?: string[] }): Promise<boolean> => {
        const origins = permissions.origins ?? [];
        this.requested.push(...origins);
        if (this.requestAnswer) for (const origin of origins) this.granted.add(origin);
        return this.requestAnswer;
      },
      onAdded: this.onAdded,
      onRemoved: this.onRemoved,
    },
    scripting: {
      executeScript: async (injection: { target: { tabId: number }; files?: string[] }): Promise<unknown[]> => {
        const { tabId } = injection.target;
        if (!this.canScript(tabId)) throw new Error('Cannot access contents of the page.');
        this.injections.push(tabId);
        this.onInject(tabId);
        return [];
      },
    },
    tabs: {
      query: async (): Promise<FakeTab[]> => this.tabs.filter((tab) => tab.active),
      sendMessage: async (tabId: number, message: unknown): Promise<unknown> => {
        const receiver = this.receivers.get(tabId);
        if (receiver === undefined) {
          throw new Error('Could not establish connection. Receiving end does not exist.');
        }
        this.sent.push({ tabId, message });
        return receiver(structuredClone(message));
      },
      onActivated: this.onActivated,
      onUpdated: this.onUpdated,
    },
    sidePanel: {
      setPanelBehavior: async (): Promise<void> => undefined,
    },
  };

  canScript(tabId: number): boolean {
    if (this.activeTabGrants.has(tabId)) return true;
    const url = this.tabs.find((tab) => tab.id === tabId)?.url;
    if (url === undefined) return false;
    const parsed = new URL(url);
    return this.granted.has(`${parsed.protocol}//${parsed.hostname}/*`);
  }

  /** Delivers a tab message to `chrome.runtime.onMessage` listeners, as a content script would get it. */
  deliverToRuntimeListeners(message: unknown, sender: FakeSender): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const keptOpen = this.onMessage.emit(message, sender, resolve);
      if (!keptOpen.includes(true)) queueMicrotask((): void => reject(new Error('no async response')));
    });
  }
}

export function installFakeChrome(): FakeChrome {
  const fake = new FakeChrome();
  // The one deliberate cast: the fake covers only the surface under test.
  (globalThis as { chrome?: unknown }).chrome = fake.api as unknown as typeof chrome;
  return fake;
}
