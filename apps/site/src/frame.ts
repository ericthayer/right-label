/** Gets the demo app's API out of its same-origin iframe, once the app has booted. */
import { DEMO_GLOBAL, DEMO_READY, isDemoApi, type DemoApi } from './bridge.js';

const TIMEOUT_MS = 15_000;

function read(frame: HTMLIFrameElement): DemoApi | null {
  try {
    const api: unknown = frame.contentWindow ? Reflect.get(frame.contentWindow, DEMO_GLOBAL) : undefined;
    return isDemoApi(api) ? api : null;
  } catch {
    // Cross-origin: never the case on this site, but never throw from here.
    return null;
  }
}

export function connectFrame(frame: HTMLIFrameElement): Promise<DemoApi> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('The demo app did not start.')), TIMEOUT_MS);
    const done = (api: DemoApi): void => {
      window.clearTimeout(timer);
      resolve(api);
    };
    const attach = (): void => {
      const api = read(frame);
      if (api) return done(api);
      frame.contentWindow?.addEventListener(DEMO_READY, () => {
        const ready = read(frame);
        if (ready) done(ready);
      }, { once: true });
    };
    // The frame may already have loaded before this module ran.
    if (frame.contentDocument?.readyState === 'complete') attach();
    frame.addEventListener('load', attach);
  });
}
