// Builds the demo site into apps/site/dist: static files from public/, plus two
// bundles compiled from the workspace sources (no package build needed first):
//   landing.js       the landing page (studio element + demo wiring)
//   demo/host.js     the runtime, inside the stand-in app
// Run from anywhere: node apps/site/scripts/build.mjs
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packages = path.resolve(site, '../../packages');
const dist = path.join(site, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(path.join(site, 'public'), dist, { recursive: true });

const alias = {
  ...Object.fromEntries(
    ['core', 'detect', 'runtime', 'studio'].map((name) => [`@right-label/${name}`, path.join(packages, name, 'src/index.ts')]),
  ),
  '@right-label/studio/webmcp': path.join(packages, 'studio/src/webmcp.ts'),
};
await build({
  entryPoints: { landing: path.join(site, 'src/landing.ts'), 'demo/host': path.join(site, 'src/host.ts') },
  outdir: dist,
  bundle: true,
  minify: true,
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  format: 'esm',
  target: 'es2022',
  sourcemap: true,
  alias,
  logLevel: 'warning',
});
console.log(`Built ${path.relative(process.cwd(), dist) || dist}`);
