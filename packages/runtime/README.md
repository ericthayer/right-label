# @right-label/runtime

Applies a Right Label theme to a live page: CSS variable overrides, literal colour rewrites and logo replacement, under a strict CSP.

```sh
npm install @right-label/runtime
```

Use `applyTheme(spec, { tokenMap })` with a pinned map, or the `<right-label-theme>` element via `defineThemeElement()`. Pair it with `@right-label/server` for a branded first paint. Safe to import during server rendering; call it in the browser.

- [API reference](https://github.com/ericthayer/right-label/blob/main/docs/api.md)
- [Project README](https://github.com/ericthayer/right-label#readme)
- [Framework examples](https://github.com/ericthayer/right-label/tree/main/examples)

MIT licensed.
