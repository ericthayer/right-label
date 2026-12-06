// Bundles the studio demo: node packages/studio/scripts/build-demo.mjs, then serve packages/studio over HTTP
// (e.g. python3 -m http.server -d packages/studio) and open /demo/index.html. Module scripts do not load from file://.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));

await build({
  absWorkingDir: root,
  entryPoints: ['demo/demo.ts'],
  outfile: 'demo/dist/demo.js',
  bundle: true,
  format: 'esm',
  target: 'chrome116',
  sourcemap: true,
});
console.log(`Built ${root}demo/dist/demo.js`);
