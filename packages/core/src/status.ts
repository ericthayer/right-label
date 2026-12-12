/**
 * Status semantics (danger, warning, success, info) in CSS names and
 * selectors. Shared by detect, which keeps status colours out of brand roles,
 * and the runtime, which never rewrites colours inside status rules. Pure.
 */

/** Words that name a status. `alert`, `muted` and `chart` are not statuses (`.alert-primary` is the brand). */
const STATUS_WORDS: ReadonlySet<string> = new Set([
  'danger', 'error', 'errors', 'destructive', 'success', 'warning', 'warn', 'info', 'invalid', 'valid',
  'negative', 'positive', 'critical', 'caution',
]);

/**
 * Words that may follow a status word in a class or attribute without
 * changing what it names: `.bg-danger-subtle`, `.error-message`,
 * `.is-invalid`, `.danger-hover`. Anything else makes the word part of a
 * content name (`.success-story`, `.success-quote`).
 */
const STATUS_TRAILERS: ReadonlySet<string> = new Set([
  'subtle', 'emphasis', 'emphasized', 'light', 'lighter', 'dark', 'darker', 'bg', 'background', 'text', 'fg',
  'foreground', 'border', 'color', 'colour', 'hover', 'active', 'focus', 'focused', 'visible', 'disabled', 'link',
  'message', 'messages', 'msg', 'icon', 'outline', 'outlined', 'solid', 'soft', 'ghost', 'fill', 'filled', 'plain',
  'button', 'btn', 'label', 'state', 'rgb', 'contrast', 'content', 'inverse', 'inverted', 'strong', 'weak', 'muted',
  'base', 'main', 'default', 'alt', 'true', 'hint', 'feedback', 'tooltip', 'ring', 'shadow',
]);

function words(ident: string): string[] {
  return ident
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
}

/**
 * True when a custom property name names a status: `--sl-color-danger-600`, `--bs-success-rgb`, `--chakra-colors-fg-error`.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function isStatusName(name: string): boolean {
  return words(name).some((word) => STATUS_WORDS.has(word));
}

/** True when an identifier names a status: the status word comes last, or only modifiers and numbers follow it. */
function isStatusIdent(ident: string): boolean {
  const list = words(ident);
  const at = list.findIndex((word) => STATUS_WORDS.has(word));
  return at !== -1 && list.slice(at + 1).every((word) => STATUS_TRAILERS.has(word) || /^\d+$/.test(word));
}

/**
 * True when a selector targets status UI: `.btn-danger`, `.ui.negative`,
 * `.is-invalid`, `[variant=danger]`, `[aria-invalid=true]`, `:invalid`,
 * `.text-bg-warning`, `.errorText`. Not a content name that merely contains
 * a status word (`.featured-success-story .success-quote`).
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function isStatusSelector(selector: string): boolean {
  return selector.split(/[^\w-]+/).some((ident) => ident !== '' && isStatusIdent(ident));
}
