# Right Label with Angular

Angular 22: standalone components, signals and `input()`, `OnPush`, `@if` /
`@for`, zoneless, TypeScript strict with `strictTemplates`. Each tenant's page
is prerendered with its theme already in `<head>`.

```sh
# from the repo root, once
pnpm install && node examples/pack.mjs

cd examples/angular
npm install
npm run dev        # http://localhost:4200/acme (server-rendered in dev too)
npm run build      # dist/browser: one prerendered page per tenant
npm run typecheck
```

Serve `dist/browser` with any static file server to try the production build.

## Files

| File | What it does |
|---|---|
| [`src/app/branding.ts`](src/app/branding.ts) | `Branding`, the one seam the app talks to, and `BrowserBranding`: `applyTheme(spec, { tokenMap })` once, `update(spec)` when the tenant changes, `remove()` for a tenant without a theme. Waits for hydration before its first call. |
| [`src/app/branding.server.ts`](src/app/branding.server.ts) | `ServerBranding`: appends `renderThemeCss(spec, tokenMap)` to `<head>` as `<style data-right-label-ssr>`, with Angular's `CSP_NONCE` when one is provided. |
| [`src/app/app.config.server.ts`](src/app/app.config.server.ts) | Swaps `ServerBranding` in for server rendering, so `@right-label/server` never reaches the browser bundle. |
| [`src/app/workspace.ts`](src/app/workspace.ts) | The page. The `:tenant` route parameter arrives as a signal input; an `effect` passes the tenant's spec to `Branding`. |
| [`src/app/app.routes.server.ts`](src/app/app.routes.server.ts) | Prerenders `/northwind`, `/acme`, `/globex`. |
| [`src/app/tenants.ts`](src/app/tenants.ts) | The tenant table and the pinned map, checked with `isThemeSpec` / `isTokenMap`. Stands in for your API. |

## Notes

- Moving between tenants uses `routerLink`; the router reuses the component,
  so the runtime updates the theme in place without re-detecting.
- For tenants only your server knows, switch `app.routes.server.ts` to
  `RenderMode.Server` (with `outputMode: "server"` and an `ssr.entry` server in
  `angular.json`, as `ng new --ssr` sets up);
  `ServerBranding` works per request unchanged. Static hosting under a strict
  CSP needs the style's `'sha256-…'` hash instead of a nonce
  ([content-security-policy.md](../../docs/content-security-policy.md#server-first-paint)).
- The runtime is imported where it is used (`import('@right-label/runtime')`),
  which keeps it out of the server bundle. A static import is fine too: the
  service is also part of the server bundle, and importing the runtime there
  does not throw; only `applyTheme` has to run in the browser.
