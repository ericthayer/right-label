# Flash-free first paint

Without help, every page load paints your own brand first. The tenant's
colors arrive later, once the runtime has loaded, fetched the theme and
applied it. In the Chromium proof below that window is **1.5 s** of the
vendor's blue on a page with a slow stylesheet and a slow theme endpoint.
`@right-label/server` closes it. It renders the theme into the first HTML
response, so the first frame is already the tenant's.

```sh
npm i @right-label/server
```

```ts
import { renderThemeHead } from '@right-label/server';

// spec: the tenant's ThemeSpec (from your DB). tokenMap: your pinned map (docs/pinned-maps.md).
const head = renderThemeHead(spec, tokenMap, { nonce: res.locals.cspNonce });
html = html.replace('</head>', () => `${head}</head>`); // a function, so `$` in the theme stays literal
```

`renderThemeHead(spec, tokenMap, options?)` returns one
`<style data-right-label-ssr>` element, or `''` when the theme overrides
nothing or either input is malformed (both are validated with `isThemeSpec` /
`isTokenMap`).

| Option | Meaning |
|---|---|
| `nonce` | CSP nonce for the `<style>`. Must be base64 or base64url; anything else throws a `TypeError` (a server bug, not tenant data). |
| `baseUrl` | URL of the page being rendered, so relative logo sources resolve exactly as the runtime resolves them. Required for relative sources: without it, a logo with a relative source is left out of the first paint and the runtime paints it on load. Absolute and `data:` sources need neither. |

There are no contrast options. The server compiles exactly as the runtime
does, so the first paint never differs from what the runtime applies.

`renderThemeCss(spec, tokenMap, options?)` returns only the stylesheet text,
for frameworks that render their own `<style>`. Mark that element with
`SERVER_STYLE_ATTRIBUTE` (`data-right-label-ssr`) so the runtime adopts it:

```tsx
// Next.js app router, app/layout.tsx
import { SERVER_STYLE_ATTRIBUTE, renderThemeCss } from '@right-label/server';

const css = renderThemeCss(await tenantTheme(), tokenMap);
<head>
  <style {...{ [SERVER_STYLE_ATTRIBUTE]: '' }} nonce={nonce} dangerouslySetInnerHTML={{ __html: css }} />
</head>
```

The package is DOM-free and Node-free (it is compiled without the DOM lib and
bundles with esbuild `--platform=neutral`). It runs in Node, edge runtimes
(Cloudflare Workers, Vercel Edge, Deno; it needs only `URL`) and static
builds (render one HTML file per tenant at build time). Output is
deterministic for a given spec and map, so cache the CSS per tenant and wrap it
in the nonce'd element per request.

## What is in the first paint

| Part of the theme | First paint | Why |
|---|---|---|
| Tier 1: CSS custom property overrides | **Yes** | Pure CSS from spec + map. Declared `!important`, so it wins wherever the `<style>` sits in `<head>`, even before your own stylesheets. The runtime declares them `!important` too, so a host rule that is more specific (or an inline style) cannot win back after load. |
| Logo swap for `img`, `background-image`, `inline-svg` and `text` slots | **Yes**, header slots only inside `header`/`[role=banner]`, or inside the slot's `region` | Pure CSS, the same rules the runtime writes. The server has no DOM, so it always confines header slots to header landmarks: look-alikes elsewhere (sponsors, partner walls, the footer) are never painted, even without JavaScript. On a page without a header landmark, detect names the bar that serves as the header (a full-width top or sticky bar holding the logo) as the slot's `region`, and the server and the runtime confine the slot to it instead. A header logo in neither (no landmark, no bar, such as a logo in a side column) is swapped by the runtime on load instead. The server also cannot count matches, so run `right-label check` in CI: it fails a map whose selector would paint more than one element. |
| Contrast fixes on foreground variables | **Yes** | Part of tier 1. |
| Tier 2: hard-coded color literals | **No** | A theme stores no host selectors by design. The runtime finds the rules that hard-code a brand color by reading the live CSSOM after your stylesheets load. Those elements show your color until the runtime applies. If that matters, move them onto variables. |
| Favicon `href`, logo `alt` | **No** | Attributes, not CSS. The runtime sets them; neither is page paint. |
| Auto mode (no pinned map) | **No** | The server needs the map. |

No `<script>` is needed. The marker attribute is the whole handshake.

## Handover to the runtime

Give the runtime the **same pinned map**
(`applyTheme(spec, { tokenMap })` or `<right-label-theme src token-map>`).
`applyTheme` then adopts the server style:

1. It never reads the server style as host CSS, so tier 2 cannot rewrite it.
2. It installs its own adopted stylesheet (tier 1 + tier 2 + logos) and removes the server `<style>` **in the same task**, so no frame paints in between.
3. `remove()` restores your own brand; the server style does not come back.

Without a pinned map (auto mode), the runtime removes the server style
*before* detecting, because detection would otherwise read the tenant's
colors as yours. That brings the flash back, so do not mix server rendering
with auto mode.

The bundle cost of adoption in the runtime is 91 B gzip. The runtime's
first-paint core (the entry chunk of a code-split build plus the chunks it
imports statically, core and detect external) is 5,225 B gzip, under its
5,376 B budget; the on-demand `style-element` and `refetch` chunks are not
counted.

## Security

Spec and map are untrusted input. Every color in the output is re-serialized
from a parsed color, never echoed. Variable names must match a strict pattern,
and scopes and logo selectors must pass `isSafeScope` (no `{ } ; < @`,
comments or unbalanced brackets). Logo URLs must be http(s) or `data:image/*`
and are written only as quoted, escaped CSS strings. On top of that, every `<`
in the output is escaped as `\3c `, so nothing can close the `<style>` element
or open a comment. A `$` that `String.replace` would expand (`` $` ``, `$'`, `$&`)
is escaped as `\24 `, so a logo URL cannot paste the rest of your page into the
style; pass a function to `replace` anyway, as above. Hostile inputs (`</style><script>`, `javascript:` logos,
selector break-outs) are covered in `packages/server/src/head.test.ts`.

For the CSP directives the server style and the runtime need, see
[Content Security Policy](content-security-policy.md).

## Proof

`node packages/server/scripts/verify-browser.mjs` serves a fixture with a
render-blocking stylesheet delayed 1 s and a theme endpoint delayed 1.5 s,
under a nonce CSP. It captures every rendered frame two ways: screenshots
sampled for pixels, and a `requestAnimationFrame` recorder installed before
any page script. It asserts that:

- the runtime-only page paints the host color first (the flash is real, 1.5 s);
- with the server style, no frame ever paints the host color on tier-1 elements, the header border or the logo, and the first painted frame is already the tenant's;
- tier 2 is absent at first paint and present once the runtime applies;
- no frame falls between the server style leaving and the runtime sheet arriving;
- fonts and every box are identical to the unthemed page, at first paint and after the runtime applies;
- a wrong nonce is blocked by CSP;
- `renderThemeHead` runs in a bare `vm` context with only `URL`.
