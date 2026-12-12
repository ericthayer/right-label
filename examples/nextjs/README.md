# Right Label with Next.js

Next.js 16 app router, React 19, TypeScript strict. A workspace per tenant at
`/<tenant>`, each statically generated with its theme already in `<head>`.

```sh
# from the repo root, once
pnpm install && node examples/pack.mjs

cd examples/nextjs
npm install
npm run dev        # http://localhost:3000/acme
npm run build      # static pages for /northwind, /acme, /globex
npm run typecheck
```

## Files

| File | What it does |
|---|---|
| [`app/[tenant]/layout.tsx`](app/[tenant]/layout.tsx) | Root layout. Renders `renderThemeCss(theme, tokenMap)` into a `<style data-right-label-ssr>` in `<head>` (`SERVER_STYLE_ATTRIBUTE`), so the first frame is the tenant's. Holds the header logo slot and the workspace nav. |
| [`app/[tenant]/right-label-theme.tsx`](app/[tenant]/right-label-theme.tsx) | Client component that renders `<right-label-theme src token-map>`. React 19 renders custom elements natively; the element is defined after hydration. On start it adopts the server style and keeps the theme on through re-renders. |
| [`lib/tenants.ts`](lib/tenants.ts) | The tenant table. Stands in for your database. |
| [`public/token-map.json`](public/token-map.json) | The pinned map, read by the layout and fetched by the element. |
| [`public/themes/*.json`](public/themes/) | Tenant `ThemeSpec`s, read by the layout and fetched by the element. |

## Notes

- The server and the element must use the **same pinned map**; that is what
  lets the runtime replace the server style without a frame in between.
- Tenant links are plain `<a>`: switching tenant is a full page load, as in a
  real product where the tenant comes from the session or subdomain. Inside one
  tenant, client navigation is fine; the root layout does not re-render.
- For a dynamic tenant (from cookies or the host name), drop
  `generateStaticParams`/`dynamicParams` and load the theme in the layout. With a
  nonce-based CSP, read the nonce from your proxy's request header and pass it
  as the `<style>`'s `nonce` and as `<right-label-theme nonce>`.
- The runtime is imported inside `useEffect` so it loads on demand. A static
  import at module top is fine too, also when Next renders the client component
  on the server; only `defineThemeElement()` has to run in the browser.
