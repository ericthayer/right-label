/**
 * Server-side theming: the tier 1 overrides and logo CSS as markup for `<head>`,
 * so the first HTML response already paints the tenant's brand.
 *
 * DOM-free and Node-free (this package compiles without the DOM lib): runs in
 * Node, edge runtimes (anything with `URL`) and static builds.
 *
 * Spec and map are untrusted (tenant- and vendor-supplied). Everything in the
 * output is built by `compileTheme` (parsed colors, vetted names and scopes)
 * and the runtime's `serverLogoRules` (vetted selectors, quoted and escaped URLs);
 * on top of that every `<` is escaped, so the text cannot close the `<style>`
 * element whatever a value contains.
 */
import { SERVER_STYLE_ATTRIBUTE, compileTheme, isThemeSpec, isTokenMap, type LogoReplacement } from '@right-label/core';
import { serverLogoRules } from '@right-label/runtime/logo';

/**
 * No contrast options on purpose: the runtime compiles with the defaults, and
 * a first paint that differs from what the runtime applies reverts on load.
 */
export interface ThemeCssOptions {
  /**
   * URL of the page being rendered, so relative logo sources resolve exactly
   * as the runtime resolves them. Required for relative sources: without it a
   * logo whose source is relative is left out of the first paint (the runtime
   * paints it on load) rather than guessed. Absolute and `data:` sources need
   * neither.
   */
  readonly baseUrl?: string;
}

export interface ThemeHeadOptions extends ThemeCssOptions {
  /** CSP nonce for the `<style>` element. Must be base64 or base64url. */
  readonly nonce?: string;
}

/** An absolute URL: starts with a scheme. `//host/x.png` and `/x.png` are relative. */
const ABSOLUTE = /^\s*[a-z][a-z0-9+.-]*:/i;
const NONCE = /^[A-Za-z0-9+/_-]{1,256}={0,2}$/;

/** `$$`, `$&`, `` $` ``, `$'`, `$1`, `$<`: patterns `String.replace` expands in a replacement string. An escaped backslash is matched to step over it. */
const REPLACEMENT_PATTERN = /\\\\|\\?\$(?=[$&`'\d<])/g;

/**
 * Makes CSS text inert inside an HTML `<style>` element (`</style`, `<!--`),
 * and inert as the second argument of `html.replace('</head>', …)`, where
 * `` $` `` in a logo URL would otherwise paste the page into the style.
 */
function escapeForStyleElement(css: string): string {
  // `<` only ever occurs inside a quoted CSS string here (scopes and selectors
  // reject it), where the escape `\3c ` means the same character.
  return css.replace(REPLACEMENT_PATTERN, (found) => (found === '\\\\' ? found : '\\24 ')).replace(/</g, '\\3c ');
}

function resolvable(logo: LogoReplacement, baseUrl: string | undefined): boolean {
  return baseUrl !== undefined || (typeof logo.asset.src === 'string' && ABSOLUTE.test(logo.asset.src));
}

/**
 * The stylesheet text: custom property overrides marked `!important` (as the
 * runtime marks them, so neither the server's nor the runtime's sheet loses to
 * a host inline style or more specific rule) followed by logo CSS. Empty when
 * there is nothing to override or either input is malformed.
 */
export function renderThemeCss(spec: unknown, tokenMap: unknown, options: ThemeCssOptions = {}): string {
  if (!isThemeSpec(spec) || !isTokenMap(tokenMap)) return '';
  const { baseUrl } = options;
  const compiled = compileTheme(spec, tokenMap, { important: true });
  // A relative source with no base would be a guess; leave it to the runtime.
  // The fallback base is never used: every remaining source is absolute.
  const logos = serverLogoRules(
    compiled.logos.filter((logo) => resolvable(logo, baseUrl)),
    baseUrl ?? 'https://right-label.invalid/',
  );
  const css = [compiled.css.trimEnd(), logos].filter(Boolean).join('\n');
  return css === '' ? '' : `${escapeForStyleElement(css)}\n`;
}

/**
 * Markup to inline in `<head>`: one `<style data-right-label-ssr>` element, or
 * an empty string when the theme overrides nothing. The runtime adopts the
 * element and removes it once its own sheet is in place; no script is needed.
 *
 * Throws a TypeError for a malformed nonce: that is a server bug, not tenant data.
 */
export function renderThemeHead(spec: unknown, tokenMap: unknown, options: ThemeHeadOptions = {}): string {
  const { nonce } = options;
  if (nonce !== undefined && !NONCE.test(nonce)) throw new TypeError('right-label: nonce must be a base64 or base64url value');
  const css = renderThemeCss(spec, tokenMap, options);
  if (css === '') return '';
  return `<style ${SERVER_STYLE_ATTRIBUTE}${nonce === undefined ? '' : ` nonce="${nonce}"`}>\n${css}</style>`;
}
