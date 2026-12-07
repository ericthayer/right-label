# @right-label/server

`renderThemeHead(spec, tokenMap, { nonce })` returns the `<style>` to inline in
`<head>` so the first paint already shows the tenant's colours and logo. It is
DOM-free and runs in Node, edge runtimes and static builds. The runtime adopts
the element. See [docs/first-paint.md](../../docs/first-paint.md).
