# right-label

The `right-label` command: runs
[`@right-label/cli`](https://www.npmjs.com/package/@right-label/cli) and
nothing else. In a project, install the CLI itself:

```sh
npm i -D @right-label/cli playwright && npx playwright install chromium
npx right-label scan http://localhost:3000/ --out token-map.json
```

Right Label swaps the logo and theme colors of a web app, and nothing else.
Documentation: <https://github.com/ericthayer/right-label#readme>.
