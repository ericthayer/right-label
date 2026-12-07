# @right-label/cli

`right-label scan` writes a pinned TokenMap for a running app and prints what to
review; `right-label check` fails CI when the app has drifted from it.

```sh
npm i -D @right-label/cli playwright && npx playwright install chromium
npx right-label scan http://localhost:3000/ --out token-map.json
npx right-label check https://preview.example.com/ --map token-map.json
```

Workflow, merge rule, drift rules and a GitHub Actions example:
[docs/pinned-maps.md](../../docs/pinned-maps.md).
