/**
 * Server-side theming: the tier 1 overrides and logo CSS as markup for `<head>`,
 * so the first HTML response already paints the tenant's brand.
 *
 * DOM-free and Node-free (this package compiles without the DOM lib): runs in
 * Node, edge runtimes (anything with `URL`) and static builds.
 *
 * Spec and map are untrusted (tenant- and vendor-supplied). Everything in the
 * output is built by `compileTheme` (parsed colours, vetted names and scopes)
 * and the runtime's `logoRules` (vetted selectors, quoted and escaped URLs);
 * on top of that every `<` is escaped, so the text cannot close the `<style>`
 * element whatever a value contains.
 */
import { SERVER_STYLE_ATTRIBUTE, compileTheme, isThemeSpec, isTokenMap, type CompileOptions } from '@right-label/core';
import { logoRules } from '@right-label/runtime/logo';

export interface ThemeCssOptions {
  readonly minContrast?: CompileOptions['minContrast'];
  readonly contrastMode?: CompileOptions['contrastMode'];
  /**
   * URL of the page being rendered, to resolve relative logo sources exactly
   * as the runtime will. Without it, relative sources resolve against the
   * site root. Absolute and `data:` sources need neither.
   */
  readonly baseUrl?: string;
}

export interface ThemeHeadOptions extends ThemeCssOptions {
  /** CSP nonce for the `<style>` element. Must be base64 or base64url. */
  readonly nonce?: string;
}

/** A host that never resolves, standing in for the page when no base is given. */
const PLACEHOLDER = 'https://right-label.invalid/';
const NONCE = /^[A-Za-z0-9+/_-]{1,256}={0,2}$/;

/** Makes CSS text inert inside an HTML `<style>` element (`</style`, `<!--`). */
function escapeForStyleElement(css: string): string {
  // `<` only ever occurs inside a quoted CSS string here (scopes and selectors
  // reject it), where the escape `\3c ` means the same character.
  return css.replace(/</g, '\\3c ');
}

/**
 * The stylesheet text: custom property overrides marked `!important` (so it
 * wins wherever it sits in `<head>`) followed by logo CSS. Empty when there is
 * nothing to override or either input is malformed.
 */
export function renderThemeCss(spec: unknown, tokenMap: unknown, options: ThemeCssOptions = {}): string {
  if (!isThemeSpec(spec) || !isTokenMap(tokenMap)) return '';
  const compiled = compileTheme(spec, tokenMap, {
    important: true,
    ...(options.minContrast !== undefined ? { minContrast: options.minContrast } : {}),
    ...(options.contrastMode !== undefined ? { contrastMode: options.contrastMode } : {}),
  });
  let logos = logoRules(compiled.logos, options.baseUrl ?? PLACEHOLDER);
  if (options.baseUrl === undefined) logos = logos.replaceAll(`"${PLACEHOLDER}`, '"/');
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
