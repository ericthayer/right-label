/**
 * The contract between the landing page and the demo app it frames. Both are
 * served from the same origin, so the page calls the app directly through
 * `window.rightLabelDemo`; nothing crosses origins.
 */
import type { ThemeSpec, TokenMap } from '@right-label/core';

/** What one apply did, for the page's status line. */
export interface ApplyReport {
  /** Wall time of the call, detection included on the first apply. */
  readonly ms: number;
  /** True when this call ran detection (auto mode, first apply after a reset). */
  readonly detected: boolean;
  readonly variables: number;
  readonly literals: number;
  readonly logoSlots: number;
  /** Foreground colours the compiler changed to keep text readable (WCAG AA). */
  readonly contrastFixes: number;
}

export interface DemoApi {
  /** Detects the app's token map without changing the page. */
  detect(): Promise<TokenMap>;
  /** Applies a theme: detects once (auto mode), then updates in place. */
  apply(spec: ThemeSpec): Promise<ApplyReport>;
  /** Removes the theme; the app is exactly as shipped again. */
  reset(): void;
}

export const DEMO_GLOBAL = 'rightLabelDemo';
/** Dispatched on the demo app's window once `DEMO_GLOBAL` is set. */
export const DEMO_READY = 'right-label-demo-ready';

/** Counts what a token map binds, for the status line. */
export function summarize(map: TokenMap): Pick<ApplyReport, 'variables' | 'literals' | 'logoSlots'> {
  let variables = 0;
  let literals = 0;
  for (const binding of Object.values(map.roles)) {
    if (!binding) continue;
    variables += binding.variables.length + (binding.foregroundVariables?.length ?? 0);
    literals += binding.literals.length;
  }
  return { variables, literals, logoSlots: map.logoSlots.length };
}

export function isDemoApi(value: unknown): value is DemoApi {
  if (typeof value !== 'object' || value === null) return false;
  return ['detect', 'apply', 'reset'].every((key) => typeof Reflect.get(value, key) === 'function');
}
