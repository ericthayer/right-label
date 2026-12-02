import { ensureContentScript, sendToTab } from './client.js';
import { loadEnabledTheme } from './storage.js';
import { classifyUrl, hasOriginPermission } from './tabs.js';

export type ReapplyOutcome =
  | 'not-loaded'
  | 'not-a-site'
  | 'no-permission'
  | 'no-theme'
  | 'inject-failed'
  | 'apply-failed'
  | 'applied';

/**
 * Service-worker handler for `chrome.tabs.onUpdated`: re-applies the saved,
 * enabled theme when a tab finishes loading a page on an origin the user has
 * granted. `activeTab` alone is deliberately not enough here. Stateless, so
 * it survives the worker being torn down between events.
 */
export async function reapplySavedTheme(
  tabId: number,
  status: string | undefined,
  url: string | undefined,
): Promise<ReapplyOutcome> {
  if (status !== 'complete') return 'not-loaded';
  const target = classifyUrl(url);
  if (target.kind !== 'site') return 'not-a-site';
  if (!(await hasOriginPermission(target.pattern))) return 'no-permission';
  const spec = await loadEnabledTheme(target.origin);
  if (spec === null) return 'no-theme';
  const injected = await ensureContentScript(tabId);
  if (!injected.ok) return 'inject-failed';
  const reply = await sendToTab(tabId, { type: 'apply', spec });
  return reply.type === 'applied' ? 'applied' : 'apply-failed';
}
