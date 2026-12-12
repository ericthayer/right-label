/**
 * Re-reads stylesheets the CSSOM will not expose (cross-origin without CORS)
 * through the caller's `fetchStylesheet`. Imported on demand: only callers
 * that pass a fetcher (the CLI, the corpus runner) load it.
 */
import type { SheetLike } from './overrides.js';

/**
 * Returns a function that fetches the text of each unreadable sheet not seen
 * before and lets the browser parse it, detached, into `fetched` (by href;
 * null while pending or when unavailable).
 */
export function refetcher(
  view: Window & typeof globalThis,
  fetchStylesheet: (href: string) => Promise<string>,
  fetched: Map<string, SheetLike | null>,
): (sheets: readonly SheetLike[]) => Promise<void> {
  return async (sheets) => {
    for (const { href } of sheets.filter(isUnreadable)) {
      if (!href || fetched.has(href)) continue;
      fetched.set(href, null);
      try {
        const copy = new view.CSSStyleSheet({ baseURL: href });
        copy.replaceSync(await fetchStylesheet(href));
        fetched.set(href, copy);
      } catch {
        // Stays unreadable; its hard-coded colours are left as they are.
      }
    }
  };
}

function isUnreadable(sheet: SheetLike): boolean {
  try {
    return !sheet.cssRules;
  } catch {
    return true;
  }
}
