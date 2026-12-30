# Framework examples

Three minimal apps that theme a multi-tenant product with Right Label, each
in its framework's own idiom. All three use the same host design (a header
logo and a `--brand` color), the same pinned [`token-map.json`](nextjs/public/token-map.json)
and the same two tenant themes (Acme, Globex), plus a vendor workspace with
no theme (Northwind).

| Example | Framework | Theme applied with | First paint |
|---|---|---|---|
| [`nextjs/`](nextjs/) | Next.js 16, React 19, app router | `<right-label-theme>` in a client component | `renderThemeCss` in the root layout, statically generated per tenant |
| [`angular/`](angular/) | Angular 22: standalone, signals, OnPush, `@if`/`@for` | `applyTheme` / `update` / `remove` from a service | `renderThemeCss` in a server-only provider, prerendered per tenant |
| [`nuxt/`](nuxt/) | Nuxt 4, Vue 3 `<script setup>` | `applyTheme` / `update` / `remove` in `app.vue` | `renderThemeHead` in a Nitro `render:html` hook |

Each one:

- paints the tenant's colors and logo in the first frame (no flash of the
  vendor's brand), then hands over to the runtime with the same pinned map
  ([first-paint.md](../docs/first-paint.md#handover-to-the-runtime));
- uses only the public API in [docs/api.md](../docs/api.md);
- is TypeScript strict and has a `typecheck` script;
- keeps the markup accessible: `lang`, a labeled `nav` landmark with
  `aria-current`, a real `<button>`, visible focus, and brand colors that
  keep 4.5:1 against white (vendor 5.2, Acme 4.7, Globex 5.0). The runtime
  sets the logo's `alt` to the tenant's.

## Run one

The examples are not part of the pnpm workspace, so their frameworks never
enter the root install. They install Right Label from tarballs
packed from this checkout, so they test the code here and not the last release:

```sh
# once, from the repo root: build the packages and pack them into examples/.packs/
pnpm install
node examples/pack.mjs

cd examples/nextjs   # or angular, nuxt
npm install
npm run dev
```

Run `node examples/pack.mjs` and `npm install` again after changing a
package. To use the published packages instead, replace each `file:../.packs/…`
dependency with a version and drop `core` and `detect`, which the runtime and
server bring in themselves.

CI (`examples` job in `.github/workflows/ci.yml`) packs the packages, then
installs, type-checks and builds every example.

## In your own app

1. Pin your token map: `npx right-label scan http://localhost:3000/ --out token-map.json`
   ([pinned-maps.md](../docs/pinned-maps.md)). The map here is written by
   hand for the demo page.
2. Store each tenant's theme after `validateThemeSpec`
   ([api.md](../docs/api.md#validating-on-the-server)). The examples read
   theirs from JSON files.
3. Render the theme into the first response and give the runtime the same map,
   as the examples do.
4. Under a strict CSP, pass your per-request nonce to the server style and allow
   `data:` in `img-src` for studio-uploaded logos
   ([content-security-policy.md](../docs/content-security-policy.md)).

## One thing to know

`@right-label/runtime` runs in the browser, but importing it is safe anywhere:
the module needs no DOM until you call it. Code that also runs during
server rendering (a React client component, `app.vue`, an Angular service) can
import it statically at the top; just call `applyTheme` / `defineThemeElement`
only in the browser (an effect, a mount hook, a browser-only provider). The
examples load it with a dynamic `import()` where it is used, which also keeps
it out of the server bundle; that is a choice, not a requirement.
