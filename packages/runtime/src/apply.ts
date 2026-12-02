import { compileTheme, type CompiledTheme, type ContrastWarning, type ThemeSpec, type TokenMap } from '@right-label/core';
import type { DetectOptions } from '@right-label/detect';
import { AttributePatches, applyLogoAttributes, logoCss, type Measure } from './logo.js';
import { observeHost } from './observe.js';
import { buildOverrides, type SheetLike } from './overrides.js';
import { createThemeSheet } from './sheet.js';

export interface ApplyOptions extends DetectOptions {
  /** Pinned map. When omitted the runtime detects one on the fly (auto mode). */
  readonly tokenMap?: TokenMap;
  /** Defaults to the current document. */
  readonly root?: Document;
  /** Re-apply after host re-renders and stylesheet changes. Default true. */
  readonly observe?: boolean;
}

export interface ThemeHandle {
  /** Token map in use, detected or pinned. */
  readonly tokenMap: TokenMap;
  readonly warnings: readonly ContrastWarning[];
  /** Swap to a new spec without re-detecting. */
  update(spec: ThemeSpec): void;
  /** Remove every override and restore the host's own branding. */
  remove(): void;
}

function hostSheets(root: Document): SheetLike[] {
  return [...Array.from(root.styleSheets), ...root.adoptedStyleSheets];
}

/** Applies a theme to a live page. Resolves once the first paint is themed. */
export async function applyTheme(spec: ThemeSpec, options: ApplyOptions = {}): Promise<ThemeHandle> {
  const root = options.root ?? document;
  // Loaded on demand so pinned-mode consumers never pay for detection.
  const tokenMap =
    options.tokenMap ?? (await (await import('@right-label/detect')).detectTokenMap(root, options));

  const view = root.defaultView;
  const measure: Measure = (selector) => {
    try {
      const element = root.querySelector(selector);
      return element && view ? view.getComputedStyle(element) : null;
    } catch {
      return null;
    }
  };

  let compiled: CompiledTheme = compileTheme(spec, tokenMap);
  let logos = logoCss(compiled.logos, root.baseURI, measure);
  let removed = false;
  const sheet = createThemeSheet(root);
  const patches = new AttributePatches();
  /** Parsed copies of stylesheets the CSSOM will not expose, by href. Null: unavailable. */
  const fetched = new Map<string, SheetLike | null>();

  const render = (): void => {
    const overrides = buildOverrides(hostSheets(root), compiled.literals, {
      baseUrl: root.baseURI,
      skip: sheet.owns,
      fallback: (href) => fetched.get(href),
    });
    sheet.set([compiled.css, overrides, logos].filter(Boolean).join('\n'));
    applyLogoAttributes(root, compiled.logos, patches);
  };

  /** Fetches the text of unreadable sheets and lets the browser parse it, detached. */
  const fetchUnreadable = async (): Promise<void> => {
    const { fetchStylesheet } = options;
    if (!fetchStylesheet || !view) return;
    for (const { href } of hostSheets(root).filter(isUnreadable)) {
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

  await fetchUnreadable();
  render();

  const stop =
    options.observe === false
      ? null
      : observeHost(root, {
          isOwn: sheet.ownsNode,
          onLinks: () => applyLogoAttributes(root, compiled.logos, patches),
          onStyles: () => {
            void fetchUnreadable().then(() => {
              if (!removed) render();
            }, noop);
          },
        });

  return {
    tokenMap,
    get warnings(): readonly ContrastWarning[] {
      return compiled.warnings;
    },
    update(next: ThemeSpec): void {
      if (removed) return;
      compiled = compileTheme(next, tokenMap);
      patches.restore();
      logos = logoCss(compiled.logos, root.baseURI, measure);
      render();
    },
    remove(): void {
      if (removed) return;
      removed = true;
      stop?.();
      sheet.remove();
      patches.restore();
    },
  };
}

function noop(): void {}

function isUnreadable(sheet: SheetLike): boolean {
  try {
    return !sheet.cssRules;
  } catch {
    return true;
  }
}
