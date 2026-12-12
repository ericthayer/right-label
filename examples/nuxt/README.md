# Right Label with Nuxt

Nuxt 4, Vue 3 `<script setup>`, TypeScript strict. A workspace per tenant at
`/<tenant>`, server-rendered with its theme already in `<head>`.

```sh
# from the repo root, once
pnpm install && node examples/pack.mjs

cd examples/nuxt
npm install
npm run dev        # http://localhost:3000/acme
npm run build && npm run preview
npm run typecheck
```

## Files

| File | What it does |
|---|---|
| [`server/plugins/right-label.ts`](server/plugins/right-label.ts) | Nitro `render:html` hook: pushes `renderThemeHead(spec, tokenMap)` into `<head>` of every server-rendered page, so the first frame is the tenant's. |
| [`app/app.vue`](app/app.vue) | The shell (header logo slot, workspace nav) and the theme: `applyTheme(spec, { tokenMap })` on mount, which adopts the server style; `update(spec)` when the route's tenant changes; `remove()` for a tenant without a theme or on unmount. |
| [`app/pages/[tenant].vue`](app/pages/[tenant].vue) | The page; unknown tenants are a 404. |
| [`shared/tenants.ts`](shared/tenants.ts) | The tenant table and the pinned map, checked with `isThemeSpec` / `isTokenMap`, shared by app and server. Stands in for your database. |

## Notes

- The theme lives in `app.vue`, which never remounts, so moving between tenants
  with `NuxtLink` updates it in place: no re-detection, no flash.
- Under a strict CSP, pass your per-request nonce:
  `renderThemeHead(spec, tokenMap, { nonce })`
  ([content-security-policy.md](../../docs/content-security-policy.md)).
- The runtime is imported where it is used (`import('@right-label/runtime')`),
  so it loads on demand. A static import is fine too: `app.vue` also renders on
  the server, and importing the runtime there does not throw; only
  `applyTheme` has to run in the browser.
