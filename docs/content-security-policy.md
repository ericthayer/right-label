# Content Security Policy

Right Label works under a strict CSP: no `'unsafe-inline'` for styles or
scripts, no `'unsafe-eval'`. Nothing in `core`, `detect`, `runtime`, `server`
or `studio` calls `eval` or `new Function`, injects inline script, or writes
a `style=""` attribute. This page lists exactly what each part needs your
policy to allow.

## Quick reference

| You use | `script-src` | `style-src` | `img-src` | `connect-src` |
|---|---|---|---|---|
| Runtime, `applyTheme(spec, { tokenMap })` | where you serve the runtime bundle | nothing | logo sources (below) | nothing |
| Runtime, auto mode (no `tokenMap`) | as above, plus the lazily imported `@right-label/detect` chunk if your bundler splits it out | nothing | logo sources | nothing |
| `<right-label-theme src token-map>` | as above | nothing | logo sources | the `src` and `token-map` URLs |
| `applyTheme({ fetchStylesheet })` | as above, plus the on-demand re-read chunk if your bundler splits it out | nothing | logo sources | whatever your `fetchStylesheet` fetches |
| `@right-label/server` first paint | nothing | `'nonce-…'` for the `<style>` (or its `'sha256-…'` hash) | logo sources | nothing |
| `<right-label-studio>` | where you serve the studio bundle | nothing | `data:` (uploaded logos) and your current logo's origin | nothing |
| Browsers without constructable stylesheets (Safari < 16.4, Firefox < 101) | as above, plus the on-demand `<style>` fallback chunk if your bundler splits it out | `'nonce-…'`, passed to the runtime (below) | as above | as above |

"Nothing" means the part adds no source to that directive: `'self'` or even
`'none'` is fine.

A policy that covers a pinned-map runtime, server first paint and the studio,
with tenant logos uploaded through the studio:

```
default-src 'none';
script-src 'self';
style-src 'self' 'nonce-{per-request nonce}';
img-src 'self' data: https://logos.example.com;
connect-src 'self'
```

## Runtime

`applyTheme` puts the whole theme (variable overrides, rewritten hard-coded
colours, logo CSS) in one **constructable stylesheet** in
`document.adoptedStyleSheets`. `style-src` governs `<style>` elements,
`style=""` attributes and stylesheet loads, not stylesheets built with
`new CSSStyleSheet()` and `replaceSync()`, so the runtime needs no
`style-src` allowance at all. Setting styles through the CSSOM
(`element.style.color = …`) is not blocked either; the studio uses that for its
swatches and meter.

The remaining attribute writes are a favicon's `href` and a logo's `alt` or
`aria-label`. None is a style attribute.

**Old browsers.** Where `new CSSStyleSheet()` is unavailable (Safari before
16.4, Firefox before 101), the runtime falls back to one
`<style data-right-label>` element. Under a strict `style-src` that element
needs a nonce. Without one the browser blocks it and the theme does not apply.
The runtime takes the nonce from, in order:

1. the `nonce` option: `applyTheme(spec, { tokenMap, nonce })`;
2. the `nonce` attribute of `<right-label-theme nonce="…">`;
3. the first `<style nonce>` or `<script nonce>` already in the page.

Pass the option or the attribute when your nonce is only in the CSP header.
With `style-src 'self'` and no nonce, the fallback cannot work. Modern
browsers never take this path. The fallback is loaded with a dynamic
`import()` only where it is needed, so if your bundler emits it as a separate
chunk, `script-src` must allow wherever that chunk is served from (like
detect, below).

**Detection.** Auto mode loads `@right-label/detect` with a dynamic
`import()`. Detection only reads the CSSOM and computed styles. It fetches
nothing and builds no styles. If your bundler emits detect as a separate chunk,
`script-src` must allow wherever that chunk is served from. Pinned mode never
loads it.

**Cross-origin stylesheets.** The runtime cannot read a cross-origin sheet
served without CORS. If you pass `fetchStylesheet(href)` so it can rewrite
hard-coded colours there, your function does the fetch, so `connect-src` must
allow those origins. The fetched text is parsed into a detached constructable
sheet, which needs no `style-src` allowance. The code that does this is
loaded with a dynamic `import()` only when you pass `fetchStylesheet`; if your
bundler splits it out, `script-src` must allow that chunk too.

## Server first paint

`renderThemeHead(spec, tokenMap, { nonce })` returns one
`<style data-right-label-ssr nonce="…">` element. It is a real `<style>`
element, so it needs either:

- **a nonce**: pass the same per-request nonce that your CSP header carries.
  It must be base64 or base64url; anything else throws a `TypeError`;
- **or a hash**, for static builds with no per-request nonce: the output is
  deterministic per spec and map, so add `'sha256-…'` of the exact text between
  the tags to `style-src`. If you render your own element from
  `renderThemeCss`, hash the text you put inside it.

A wrong or missing nonce does not break the page. The browser blocks the
style, the first paint shows your own brand, and the runtime themes the page
once it applies, as it would without the server style. See
[Flash-free first paint](first-paint.md).

## Studio

`<right-label-studio>` renders in a shadow root and styles it with one shared
constructable stylesheet (`shadowRoot.adoptedStyleSheets`). It needs no
`style-src` allowance. Its markup contains no `style=""` attribute or inline
handler.

- `img-src data:`: a logo uploaded in the studio is read into a `data:image/…`
  URL and shown as a preview.
- `img-src` for the origin of the current logo you pass as `currentLogoSrc`.

The studio does not support Trusted Types enforcement
(`require-trusted-types-for 'script'`). It fills its template from a constant
string through `innerHTML`, which that directive blocks. The runtime and server
output have no Trusted Types sinks.

## Logos

Logos are painted through CSS `background-image: url(…)` and, for favicons,
the link's `href`. Both load under `img-src`. Allow:

- `data:` if any tenant logo is a data URL. Logos uploaded in the studio
  always are;
- every origin that tenant logos are served from (`https://logos.example.com`).
  Relative logo URLs need `'self'`.

The runtime and server accept only http(s) and `data:image/{png,jpeg,gif,webp,svg+xml}`
logo URLs; `blob:`, `javascript:` and other `data:` types are dropped before
they reach CSS.

## Proof

`node packages/runtime/scripts/verify-browser.mjs` serves a fixture under two
CSP headers with no `'unsafe-inline'`: `style-src 'self'`, and `style-src 'self'
'nonce-…'` with the nonce only in the header. A `securitypolicyviolation`
listener, installed before any page script, records every violation. The suite
asserts that there are zero violations while it:

- applies, updates and removes a theme with `applyTheme` (including a `data:` logo);
- does the same with `<right-label-theme>`;
- applies and removes in auto mode;
- with constructable stylesheets disabled, applies, updates and removes through the `<style>` fallback with the `nonce` option and with `<right-label-theme nonce>`.
- from a code-split ESM build under `script-src 'self'`, loads the `<style>` fallback and `fetchStylesheet` chunks only when they are needed, and themes through each.

It also asserts that the fallback without a nonce is blocked under
`style-src 'self'`, as documented above.
`node packages/server/scripts/verify-browser.mjs` asserts zero violations for
the nonce'd server style, with and without the runtime, and a `style-src-elem`
violation for a wrong nonce.
