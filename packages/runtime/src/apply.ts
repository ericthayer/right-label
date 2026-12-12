import {
  SERVER_STYLE_ATTRIBUTE,
  compileTheme,
  type CompiledTheme,
  type ContrastWarning,
  type LogoReplacement,
  type ThemeSpec,
  type TokenMap,
} from '@right-label/core';
import type { DetectOptions } from '@right-label/detect';
import { AttributePatches, applyLogoAttributes, logoRules } from './logo.js';
import { observeHost } from './observe.js';
import { buildOverrides, type SheetLike } from './overrides.js';
import { createThemeSheet } from './sheet.js';

/**
 * Tier 1 overrides are `!important`, as the server marks them: otherwise a
 * host inline style or more specific rule beats the runtime's sheet, and the
 * page reverts from the server's first paint to the host colour on load.
 * The runtime's sheet is applied last, so between `!important` rules it wins.
 */
const TIER1 = { important: true } as const;

export interface ApplyOptions extends DetectOptions {
  /** Pinned map. When omitted the runtime detects one on the fly (auto mode). */
  readonly tokenMap?: TokenMap;
  /** Defaults to the current document. */
  readonly root?: Document;
  /** Re-apply after host re-renders and stylesheet changes. Default true. */
  readonly observe?: boolean;
  /**
   * CSP nonce, used only where the browser lacks constructable stylesheets and
   * the theme falls back to a `<style>` element. Defaults to the nonce of the
   * page's first nonce'd `<style>` or `<script>`.
   */
  readonly nonce?: string;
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

/**
 * Applies a theme to a live page. Resolves once the first paint is themed.
 *
 * A `<style data-right-label-ssr>` rendered by `@right-label/server` is
 * adopted: it is never read as a host stylesheet, and it is removed in the
 * same task that installs the runtime's own sheet (which carries the same
 * overrides plus tier 2), so nothing paints in between. In auto mode it is
 * removed before detection, which would otherwise read the theme as the host.
 */
export async function applyTheme(spec: ThemeSpec, options: ApplyOptions = {}): Promise<ThemeHandle> {
  const root = options.root ?? document;
  const server = Array.from(root.querySelectorAll<HTMLStyleElement>(`style[${SERVER_STYLE_ATTRIBUTE}]`));
  const dropServer = (): void => server.forEach((element) => element.remove());
  if (!options.tokenMap) dropServer();
  // Loaded on demand so pinned-mode consumers never pay for detection.
  const tokenMap =
    options.tokenMap ?? (await (await import('@right-label/detect')).detectTokenMap(root, options));

  const view = root.defaultView;
  let compiled: CompiledTheme = compileTheme(spec, tokenMap, TIER1);
  let removed = false;
  const sheet = createThemeSheet(root, options.nonce);
  const patches = new AttributePatches();
  /** Parsed copies of stylesheets the CSSOM will not expose, by href. Null: unavailable. */
  const fetched = new Map<string, SheetLike | null>();

  /**
   * Re-asserts the logos' attributes and returns the slots the guard keeps;
   * cheap, so it runs on every host re-render.
   */
  const renderLogos = (): LogoReplacement[] => applyLogoAttributes(root, compiled.logos, patches);

  const render = (): void => {
    const overrides = buildOverrides(hostSheets(root), compiled.literals, {
      baseUrl: root.baseURI,
      skip: (other) => sheet.owns(other) || server.some((element) => element.sheet === other),
      fallback: (href) => fetched.get(href),
    });
    // One guard pass for both halves: the sheet paints exactly the slots whose attributes were set.
    sheet.set([compiled.css, overrides, logoRules(renderLogos(), root.baseURI)].filter(Boolean).join('\n'));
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
  dropServer();

  const stop =
    options.observe === false
      ? null
      : observeHost(root, {
          isOwn: sheet.ownsNode,
          sheets: () => hostSheets(root).filter((other) => !sheet.owns(other)),
          onLogos: renderLogos,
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
      compiled = compileTheme(next, tokenMap, TIER1);
      patches.restore();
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
