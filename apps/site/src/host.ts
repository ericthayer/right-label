/**
 * Runs inside the demo app. Exposes `DemoApi` to the landing page and drives the
 * real `@right-label/runtime` in auto mode: no token map is given, so the first
 * apply detects how the app expresses its brand, exactly as on any other site.
 */
import { applyTheme, type ThemeHandle } from '@right-label/runtime';
import { detectTokenMap } from '@right-label/detect';
import type { ThemeSpec } from '@right-label/core';
import { DEMO_GLOBAL, DEMO_READY, summarize, type ApplyReport, type DemoApi } from './bridge.js';

let handle: ThemeHandle | null = null;
/** Serialises applies so a fast run of clicks cannot race two detections. */
let queue: Promise<unknown> = Promise.resolve();

async function applyNow(spec: ThemeSpec): Promise<ApplyReport> {
  const start = performance.now();
  const detected = handle === null;
  if (handle === null) handle = await applyTheme(spec);
  else handle.update(spec);
  const ms = Math.round(performance.now() - start);
  const contrastFixes = handle.warnings.filter((warning) => warning.fixed).length;
  return { ms, detected, contrastFixes, ...summarize(handle.tokenMap) };
}

const api: DemoApi = {
  detect: () => detectTokenMap(document),
  apply(spec) {
    const run = queue.then(() => applyNow(spec));
    queue = run.catch(() => undefined);
    return run;
  },
  reset() {
    queue = queue.then(() => {
      handle?.remove();
      handle = null;
    });
  },
};

Reflect.set(window, DEMO_GLOBAL, api);
window.dispatchEvent(new Event(DEMO_READY));
