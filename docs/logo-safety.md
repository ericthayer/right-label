# Logo safety

Tenants supply logos, so a logo is untrusted input. This page states what a
`LogoAsset.src` may be, where each rule is enforced, and why.

## The policy

A logo source must be one of:

| Source | Example | Notes |
|---|---|---|
| `https:` URL | `https://cdn.example.com/acme.svg` | No user name or password in the URL |
| `http:` on a loopback host | `http://localhost:3000/logo.png` | Development only: `localhost`, `*.localhost`, `127.0.0.1`, `[::1]` |
| Same-origin relative path | `/brand/logo.svg`, `assets/logo.png` | Never `//host/…` (protocol-relative) or backslashes |
| Image `data:` URL | `data:image/svg+xml;base64,…` | `png`, `jpeg`, `gif`, `webp` or `svg+xml` only |

Anything else is rejected: `javascript:`, `vbscript:`, `data:text/html`, `blob:`, `file:`, plain `http:`, and URLs with whitespace or control characters.

For `data:` URLs the content must also pass:

- **Size:** at most 256 KB decoded (`MAX_LOGO_BYTES`).
- **Type:** raster bytes must really be the declared type (PNG, GIF, JPEG and WebP headers are read), so an HTML page renamed to `.png` is refused.
- **Dimensions:** rasters are at most 2048 × 2048 px (`MAX_LOGO_DIMENSION`). SVG is vector, so it has no pixel limit.
- **SVG content:** must be inert, as checked by `isSafeSvg` (below).

## Where it is enforced

| Where | What | API |
|---|---|---|
| `compileTheme` (core), so both the runtime and `renderThemeHead` | URL policy: a logo outside it is dropped, while colors still apply | `logoSrcProblem`, `isLogoSrc` |
| Runtime `safeLogoUrl` | The same URL policy again, for `logoCss`/`logoRules` called without `compileTheme` | `isLogoSrc` |
| Studio upload (`readLogoFile`) | Size, type sniffing, dimensions. SVG is sanitized and stored as canonical base64 | `sanitizeSvg`, `rasterSize` |
| Extension "Capture from site" | The page's logo goes through the same rules. A captured inline SVG is sanitized | `sanitizeLogoSrc` |
| A product's server, when it stores or accepts a spec | Everything above, content included. Reports problems and repairs nothing | `validateThemeSpec`, `logoSrcProblems` |

Every function here is in `@right-label/core` and needs no DOM, so it gives the same result in a browser, Node or an edge runtime. The content checks are not part of `compileTheme`, which keeps the SVG checker out of the runtime bundle.

**A server that accepts specs from tenants should call `validateThemeSpec` before storing them** ([API reference](api.md#validating-on-the-server)). `isThemeSpec` only checks the structure. To repair an SVG rather than reject it, call `sanitizeLogoSrc`.

## SVG sanitizer

`sanitizeSvg(text)` returns `{ ok, svg, removed, problems }`. `isSafeSvg(text)` returns `{ ok, problems }` and is ok only when the sanitizer would remove nothing.

- **Allowlist:** shape, paint, gradient, pattern, clip and mask, marker, text and filter elements, with their geometry and presentation attributes, `class`, `style`, `id`, `role` and `aria-*`.
- **Removed:** `script`, `foreignObject`, `iframe`, `embed`, `object`, `feImage`, SMIL animation (`animate`, `set` and others, which can retarget `href`), every `on*` attribute, prefixed editor elements and attributes (`inkscape:*`, `sodipodi:*`), and `xml:base`.
- **`href` and `xlink:href`:** only `#fragment` references are kept. On `<image>`, a base64 PNG, JPEG, GIF or WebP data URL is also kept. `xlink:href` is written out as `href`.
- **CSS** (`<style>`, `style=`, presentation attributes): removed when it has `@import` or any at-rule other than `@media`, `@keyframes` or `@supports`, a `url()` that is not a `#fragment`, `image-set()` and similar functions, `expression()`, `-moz-binding`, `javascript:`, or any backslash escape.
- **`<a>`:** unwrapped. Its children stay.
- **Whole file rejected:** a DOCTYPE with an internal subset or any `<!ENTITY` (XXE, billion laughs), undeclared entities, malformed XML, a second DOCTYPE, a root that is not `<svg>`, more than 256 levels of nesting, or more than 256 KB.
- **Reference bombs rejected:** `<use>`, masks, clips, patterns, markers and filters draw their target again at every reference, so 1 KB of nested references can draw millions of elements and hang the browser. The sanitizer counts what the references draw and rejects a file that adds more than 10,000 elements, refers back to itself, or hides a reference where it cannot be followed (a `--custom-property`). It does not price the drawing itself: a file full of heavy filters can still take a second or two to paint.
- **Output:** canonical. Double-quoted, escaped attributes; escaped text; no DOCTYPE, comments or processing instructions; one `xmlns` on the root.

It does not use `DOMParser`. XML parsers differ between engines and test DOMs (happy-dom mishandles namespaces, for example). A sanitizer that walks one engine's tree and then trusts another engine's re-parse is a well-known way past sanitizers. Instead, the tokenizer is strict: what it cannot read unambiguously is rejected rather than guessed at. The output is then rebuilt from what was kept, in a form that every XML parser reads the same way.

## Risk by render path

| Path | How the logo is used | Risk before this policy | Now |
|---|---|---|---|
| Runtime and server CSS (`background-image:url("…")`) | An SVG in CSS `url()` renders as an image: no script, no external loads. The URL is normalized by `URL` and written as one escaped CSS string. The server also escapes `<` | Low. Injection was already handled. Plain `http:` and `//host` sources were accepted: mixed content, and a request to any host from every end user's browser | Low. URL policy enforced |
| Runtime favicon (`<link rel=icon href>`) | Set with `setAttribute`, rendered as an image | Low | Low |
| Studio and extension preview (`<img src>`) | Image context, inert | Low | Low |
| A stored SVG data URL with script, used outside an image context | Inert in all current paths. It becomes stored XSS the moment a consumer inlines it (`innerHTML`), opens it in `<object>`, `<embed>` or `<iframe>`, or serves the decoded file from the product's own origin, for example a logo download or CDN path | Medium, latent. It becomes high as soon as such a consumer exists. Uploads and captured inline SVGs were stored verbatim | Sanitized on upload and capture; `validateThemeSpec` rejects it on store |
| Server-side SVG processing (resizing, rasterizing) | An XML parser on the server | XXE and billion laughs, if a library expands entities; nested references, if it draws them | Entity declarations and reference bombs are rejected |
| Mislabeled rasters | `data:image/png` holding HTML or SVG | Low | Rejected by header sniffing |

Specs stored before this policy are not migrated. They still render, because every render path above is script-inert. Run `validateThemeSpec` over them, or `sanitizeLogoSrc` on each logo, to bring them within the policy.
